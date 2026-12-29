"""Generate worn PBR swatches for the shared character UV atlas."""

from pathlib import Path

import bpy
import numpy as np
from PIL import Image, ImageDraw

SIZE = 448
rng = np.random.default_rng(42)


def noise(scale):
    n = max(2, round(SIZE / scale))
    grid = rng.normal(size=(n, n)).astype("float32")
    return np.asarray(Image.fromarray(grid).resize((SIZE, SIZE), Image.Resampling.BICUBIC))


def blend(a, b, weight):
    w = np.clip(weight[:, :, None], 0, 1)
    return (1 - w) * a + w * b


def norm(height):
    slope_y, slope_x = np.gradient(height)
    slope = np.stack([-slope_x, slope_y, np.ones_like(height)], axis=2)
    return slope / np.linalg.norm(slope, axis=2, keepdims=True) * 127 + 128


def cuts():
    img = Image.new("L", (SIZE, SIZE))
    lines = ImageDraw.Draw(img)
    for _ in range(220):
        x, y = rng.integers(0, SIZE, 2)
        a = rng.uniform(-0.35, 0.35) + rng.choice([0.2, 1.6, -0.73, -0.67])
        r = rng.exponential(15)
        lines.line((x, y, x + np.cos(a) * r, y + np.sin(a) * r), fill=int(rng.uniform(30, 230)))
    return np.asarray(img) / 255.0


def tile(k):
    y, x = np.indices((SIZE, SIZE))
    broad = noise(72) * 0.63 + noise(32) * 0.37
    fine = noise(8) * 0.6 + noise(3) * 0.4
    grain = noise(1.0)
    wear = 0.5 * broad + 0.39 * fine + 0.24 * grain
    oxide = np.clip((wear - 0.69) * 6, 0, 1)
    flecks = np.clip((grain + fine * 0.43 - 1.91) * 1.6, 0, 1)
    scratch = cuts()
    water = np.maximum(0, noise(2.4) + 0.43 * broad - 1.39)
    h = 0.078 * grain + 0.07 * fine + 0.3 * water
    rough = 142 + 15 * fine - 70 * np.clip(water, 0, 1) + 10 * grain
    steel = np.zeros_like(rough)
    gain = 1 + 0.12 * broad + 0.10 * fine + 0.06 * grain
    if k in (0, 4, 6):
        warp = np.sin((x + fine + 0.4 * broad) * 1.93)
        weft = np.sin((y - 0.71 * fine) * 1.93)
        weave = warp * weft
        h += weave * 0.075 + 0.25 * fine + 0.03 * warp
        gain += weave * 0.08 - 0.04 * weft
        base = {0: [175, 76, 32], 4: [218, 210, 183], 6: [40, 129, 128]}[k]
        col = gain[:, :, None] * base
        col = blend(col, [0.18, 0.16, 0.15] * np.array(base), oxide * 0.57 + 0.21 * scratch)
        col = blend(col, [239, 211, 166], 0.64 * flecks + 0.26 * scratch)
        rough += (0 if k == 4 else -42) + 27 * oxide
        if k == 0:
            dry = np.clip((broad + 0.37 * fine - 0.36) * 2.6, 0, 1)
            rough += 57 * dry - 30
            col = blend(col, [60, 33, 23], 0.12 * (1 - dry) + 0.28 * oxide)
    elif k in (1, 3):
        base = [168, 172, 174] if k == 1 else [215, 164, 92]
        pitting = np.clip((0.56 * broad + 0.43 * fine + 0.34 * grain - 0.765) * 7.0, 0, 1)
        tide = np.clip((0.5 * noise(11) + 0.4 * wear) * 2, 0, 1)
        col = base * gain[:, :, None]
        col = blend(col, [82, 58, 38], 0.24 * tide + 0.83 * oxide)
        col = blend(col, [59, 45, 37], 0.75 * pitting)
        col = blend(col, [252, 239, 215], 0.81 * scratch + flecks)
        h += 0.15 * fine - 0.32 * pitting - 0.18 * scratch
        rough += -64 + 57 * oxide + 38 * pitting + 20 * tide
        steel = 211 - 169 * pitting - 31 * oxide + 24 * scratch
    elif k == 2:
        col = gain[:, :, None] * [49, 48, 47]
        col = blend(col, [171, 164, 150], flecks * 0.27 + 0.34 * scratch + 0.13 * oxide)
        rough -= 37
        h += 0.05 * grain + 0.14 * oxide
    elif k == 5:
        shaft = x + 4.3 * broad + 0.52 * fine + 5.2 * np.sin(0.024 * y)
        flute = (0.5 + 0.5 * np.sin(0.31 * shaft)) ** 4
        grain_line = np.sin(1.21 * shaft + 0.3 * np.sin(0.056 * y)) * (0.91 - 0.3 * broad)
        h += 0.68 * flute + 0.21 * grain_line + 0.12 * fine
        col = gain[:, :, None] * [50, 67, 69]
        col = blend(col, [128, 161, 145], 0.48 * flute + 0.12 * grain_line)
        col = blend(col, [128, 79, 49], oxide * 0.72)
        col = blend(col, [223, 208, 164], 0.63 * flecks)
        steel = 32 + 11 * wear
        rough += -60 - 13 * flute + 21 * oxide + 9 * grain_line
    elif k == 7:
        col = (1 + (gain - 1) * 0.34)[:, :, None] * [218, 153, 125]
        h *= 0.28
        rough += 18
    else:
        creases = np.power(np.maximum(0, 1 - np.abs(fine * 1.8)), 4.0)
        col = gain[:, :, None] * [86, 66, 50]
        col = blend(col, [182, 152, 108], flecks * 0.36 + 0.42 * scratch + creases * 0.13)
        h -= 0.25 * creases + 0.15 * scratch
        rough -= 23
    if k in (0, 1, 2, 5):
        beads = np.sqrt(np.clip(water + .09 * fine - .11, 0, 1))
        h += 1.08 * beads
        rough -= 37 * beads
        col *= (1 - 0.25 * beads[:, :, None])
    orm = np.stack((np.full_like(rough, 255), np.clip(rough, 32, 220), steel), axis=2)
    return col, norm(h), orm


def atlas(material, directory):
    maps = [np.zeros((3 * SIZE, 3 * SIZE, 3), dtype="uint8") for _ in range(3)]
    for k in range(9):
        j, i = (2 - k // 3) * SIZE, (k % 3) * SIZE
        for image, patch in zip(maps, tile(k)):
            image[j : j + SIZE, i : i + SIZE] = np.clip(patch, 0, 255).astype("uint8")
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    shader = nodes.get("Principled BSDF")
    for idx, (name, data) in enumerate(zip(("Surface", "Relief", "Metal"), maps)):
        path = Path(directory) / (name + ".jpg")
        Image.fromarray(data).save(path, quality=88, subsampling=0)
        img = bpy.data.images.load(str(path))
        if idx:
            img.colorspace_settings.name = "Non-Color"
        img.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.location = (-610, 245 - 340 * idx)
        if idx == 0:
            link(tex.outputs["Color"], shader.inputs["Base Color"])
        elif idx == 1:
            normal = nodes.new("ShaderNodeNormalMap")
            normal.location = (-275, -68)
            link(tex.outputs["Color"], normal.inputs["Color"])
            link(normal.outputs["Normal"], shader.inputs["Normal"])
        else:
            split = nodes.new("ShaderNodeSeparateColor")
            split.location = (-260, -480)
            link(tex.outputs["Color"], split.inputs["Color"])
            link(split.outputs["Green"], shader.inputs["Roughness"])
            link(split.outputs["Blue"], shader.inputs["Metallic"])
