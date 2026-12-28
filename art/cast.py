"""Generate the three character rigs in Blender 4.5.3 with +Y up, +Z toward camera."""

import tempfile
from contextlib import contextmanager
from itertools import pairwise
from math import copysign, cos, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Matrix
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
canvas, steel, rubber, brass, tape, shell, scrubs, flesh, leather = range(9)
white = (1, 1, 1)


def tint(rgb, gain):
    return tuple(c * gain for c in rgb)


def spow(x, p):
    return copysign(abs(x) ** p, x)


class Part:
    def __init__(self, name):
        self.name = name
        self.points = []
        self.quads = []
        self.uv = []
        self.colors = []
        self.affine = Matrix.Identity(4)

    def mesh(self, material):
        data = bpy.data.meshes.new(self.name)
        data.from_pydata([(x, -z, y) for x, y, z in self.points], [], self.quads)
        data.update()
        data.polygons.foreach_set("use_smooth", [True] * len(self.quads))
        uv = data.uv_layers.new()
        uv.data.foreach_set("uv", self.uv)
        self.occlude(data)
        colors = data.color_attributes.new(name="Wear", type="BYTE_COLOR", domain="POINT")
        colors.data.foreach_set("color", self.colors)
        data.color_attributes.active_color_index = 0
        data.materials.append(material)
        obj = bpy.data.objects.new(self.name, data)
        bpy.context.scene.collection.objects.link(obj)
        return obj

    @contextmanager
    def pose(self, pos=(0, 0, 0), axis=(0, 1, 0), scale=(1, 1, 1)):
        saved = self.affine
        q = V((0, 1, 0)).rotation_difference(V(axis))
        self.affine = saved @ Matrix.LocRotScale(V(pos), q, V(scale))
        try:
            yield
        finally:
            self.affine = saved

    def disc(self, mat, pos, r, h, n=16, rgb=white, axis=(0, 1, 0)):
        with self.pose(pos, axis):
            self.lathe(
                mat,
                (0, 0, 0),
                [
                    (-h / 2, 0.003 * r),
                    (-h / 2, 0.935 * r),
                    (-h * 0.32, r),
                    (h * 0.32, r),
                    (h / 2, 0.935 * r),
                    (h / 2, 0.003 * r),
                ],
                n,
                rgb,
            )

    def lip(self, mat, pos, r, h, inset=0.008, n=24, rgb=white):
        self.lathe(
            mat,
            pos,
            [
                (-h * 0.51, r - inset),
                (-h * 0.49, r - inset * 0.28),
                (-h * 0.36, r),
                (h * 0.36, r),
                (h * 0.49, r - inset * 0.28),
                (h * 0.51, r - inset),
            ],
            n,
            rgb,
            twist=pi,
            uv=(0, 0.35, 1, min(1.0, (h + inset * 2) / (tau * r)) * 0.58),
        )

    def buckle(self, pos, width, height, mat=steel, r=0.006):
        x, y, z = pos
        w, h = width / 2, height / 2
        corners = [(x - w, y - h, z), (x + w, y - h, z), (x + w, y + h, z), (x - w, y + h, z)]
        self.path(mat, corners + corners[:1], r, n=6)

    def occlude(self, data):
        tree = BVHTree.FromPolygons(self.points, self.quads)
        reach = 0.067 if self.name[0] != "B" else 0.21
        samples = []
        for i in range(14):
            z = ((i + 0.5) / 14) ** 0.5
            a, r = i * 2.399963, (1 - z * z) ** 0.5
            samples.append(V((r * cos(a), r * sin(a), z)))
        for i, vertex in enumerate(data.vertices):
            v = vertex.normal
            normal = V((v.x, v.z, -v.y))
            rot = normal.to_track_quat("Z", "Y")
            start = self.points[i] + normal * 0.0017
            vis = 0
            for sample in samples:
                hit = tree.ray_cast(start, rot @ sample, reach)
                vis += (1 - hit[3] / reach) if hit[3] is not None else 0
            shade = max(0.13, (1 - vis / len(samples)) ** 1.25)
            for k in range(i * 4, i * 4 + 3):
                self.colors[k] *= shade

    def patch(
        self, mat, n, m, surface, rgb=white, *, open_seam=False, turn=False, uv=(0, 0, 1, 1), vp=None, dye=None
    ):
        start = len(self.points)
        width = n + int(open_seam)
        reverse = turn != (self.affine.determinant() < 0)
        x0, y0, sx, sy = uv
        uvs = [
            (
                (mat % 3 + 0.025 + 0.95 * (x0 + sx * k / n)) / 3,
                (mat // 3 + 0.025 + 0.95 * (y0 + sy * (vp[i] if vp else i / m))) / 3,
            )
            for i in range(m + 1)
            for k in range(n + 1)
        ]
        for i in range(m + 1):
            v = i / m
            for k in range(width):
                u = k / n
                self.points.append(self.affine @ V(surface(u, v, i)))
                color = rgb(u, v, i) if callable(rgb) else rgb
                self.colors.extend((*color, 1.0))
                if i < m and k < n:
                    a = start + i * width + k
                    b = start + i * width + ((k + 1) % width)
                    face = (a, b, b + width, a + width)
                    self.quads.append(face[::-1] if reverse else face)
                    j = i * (n + 1) + k
                    indices = (j, j + 1, j + n + 2, j + n + 1)
                    panel = dye((k + 0.5) / n, (i + 0.5) / m) if dye else mat
                    du = (panel % 3 - mat % 3) / 3
                    dv = (panel // 3 - mat // 3) / 3
                    for corner in indices[::-1] if reverse else indices:
                        ax, ay = uvs[corner]
                        self.uv.extend((ax + du, ay + dv))

    def lathe(self, mat, origin, rows, n=20, rgb=white, *, power=1, twist=0, **kwargs):
        def surface(u, v, i):
            y, r, *rest = rows[i]
            z, dx, dz = (rest + [0, 0, 0])[:3] if rest else (r, 0, 0)
            a = tau * u + twist
            return (
                origin[0] + dx + r * spow(sin(a), power),
                origin[1] + y,
                origin[2] + dz + z * spow(cos(a), power),
            )

        travel = [0]
        for a, b in pairwise(rows):
            travel.append(travel[-1] + (V(b[:2]) - V(a[:2])).length)
        self.patch(mat, n, len(rows) - 1, surface, rgb, vp=[x / travel[-1] for x in travel], **kwargs)

    def soft(self, mat, origin, dim, n=16, m=9, rgb=white, power=1):
        def surface(u, v, i):
            h = (v - 0.5) * 3.135
            r = spow(cos(h), power)
            return (
                origin[0] + dim[0] * r * spow(sin(tau * u), power),
                origin[1] + dim[1] * spow(sin(h), power),
                origin[2] + dim[2] * r * spow(cos(tau * u), power),
            )

        self.patch(mat, n, m, surface, rgb)

    def path(self, mat, points, radius, n=8, rgb=white, flat=1, guide=(0, 0, 1), **kw):
        verts = [V(p) for p in points]
        frames = []
        side = V(guide)
        for i, p in enumerate(verts):
            up = (verts[min(i + 1, len(verts) - 1)] - verts[max(i - 1, 0)]).normalized()
            if abs(side.dot(up)) > 0.995:
                side = up.orthogonal().normalized()
            right = up.cross(side).normalized()
            side = right.cross(up).normalized()
            r = radius[i] if isinstance(radius, (tuple, list)) else radius
            frames.append((right * r, side * r * flat))

        def surface(u, v, i):
            x, z = frames[i]
            return verts[i] + x * sin(tau * u) + z * cos(tau * u)

        total = sum((b - a).length for a, b in pairwise(verts))
        span = max(radius) if isinstance(radius, (tuple, list)) else radius
        kw.setdefault("uv", (0.08, 0.03, min(0.86, tau * span / max(0.001, total)), 0.94))
        self.patch(mat, n, len(verts) - 1, surface, rgb, **kw)


def export(parts, material, output):
    for p in parts:
        p.mesh(material)
    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        export_vertex_color="ACTIVE",
        export_animations=False,
        export_yup=True,
        export_materials="EXPORT",
    )


def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    material = bpy.data.materials.new("Bathyscaphe")
    material.use_nodes = True
    material.use_backface_culling = True
    return material


origin = (0, 0, 0)
x_axis = (1, 0, 0)


def gray(value):
    return (value,) * 3


def cloth(part, mat, rows, seed, wrinkling, *, n=26, m=32, rgb=white, power=0.86, panel=None):
    def sample(v):
        y = rows[0][0] * (1 - v) + rows[-1][0] * v
        k = next((i for i in range(len(rows) - 1) if rows[i + 1][0] >= y), len(rows) - 2)
        a, b = rows[k : k + 2]
        t = (y - a[0]) / (b[0] - a[0])
        return [s * (1 - t) + e * t for s, e in zip(a, b)]

    def crease(u, v):
        a = u * tau
        s = 7.3 * v * tau + seed + 2.6 * sin(2 * a + seed + v * 8)
        f = 0.7 * sin(s) + 0.24 * sin(s * 2 + sin(a)) + 0.29 * sin(a * 5 + 9 * v) + 0.3 * sin(a * 8 - 7 * v)
        intensity = 0.59 + 0.41 * sin(v * 8 + a * 2 + seed)
        return f * intensity * (0.26 + 0.74 * max(0, sin(v * pi)) ** 0.45)

    def skin(u, v, i=0, extra=0):
        y, rx, rz, dx, dz = sample(v)
        wrinkle = crease(u, v) * wrinkling + extra
        return (dx + spow(sin(u * tau), power) * (rx + wrinkle), y, dz + spow(cos(u * tau), power) * (rz + wrinkle))

    def dye(u, v, i):
        f = crease(u, v)
        return tint(rgb, min(1, 0.9 + f * 0.29))

    part.patch(mat, n, m, skin, dye, dye=panel)
    return skin


def applique(part, skin, mat, u0, u1, v0, v1, rgb=white, n=12, m=5, stitch=False):
    def at(u, v, i):
        return skin(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v, extra=0.007)

    part.patch(mat, n, m, at, rgb, open_seam=True)
    if stitch:
        for i in (0, 1):
            part.path(leather, [at(i, j / m, j) for j in range(m + 1)], 0.0017, n=4)
            part.path(leather, [at(j / n, i, j) for j in range(n + 1)], 0.0017, n=4)


def pressure_gauge(p, pos):
    with p.pose(pos, (0.12, 0.17, 1), (0.91, 0.91, 0.91)):
        p.disc(rubber, origin, 0.061, 0.041, 24)
        p.disc(brass, (0, 0.018, 0), 0.056, 0.021, 24)
        p.disc(tape, (0, 0.029, 0), 0.049, 0.004, 24)
        p.lip(steel, (0, 0.032, 0), 0.056, 0.009, 0.008)
        for i in range(17):
            a = (i - 8) * 0.29
            p.path(
                rubber if i < 13 else canvas,
                [(sin(a) * r, 0.032, -cos(a) * r) for r in (0.029 if i % 4 == 0 else 0.035, 0.044)],
                0.0017 if i % 4 == 0 else 0.0012,
                n=4,
            )
        p.path(
            rubber, [(-0.014, 0.033, 0.011), (0.005, 0.033, 0), (0.03, 0.033, -0.023)], [0.004, 0.0028, 0.0012], n=5
        )
        p.disc(brass, (0, 0.033, 0), 0.0055, 0.006, 7)


def air_pack(p):
    p.soft(rubber, (0, 0.327, 0.20), (0.157, 0.285, 0.059), 18, 8, power=0.25)
    with p.pose((-0.03, 0.266, 0.318)):
        p.lathe(
            steel,
            origin,
            [
                (-0.377, 0.013),
                (-0.369, 0.064),
                (-0.35, 0.094),
                (-0.327, 0.107),
                (-0.291, 0.113),
                (-0.229, 0.115),
                (0.197, 0.115),
                (0.269, 0.114),
                (0.288, 0.109),
                (0.314, 0.095),
                (0.34, 0.072),
                (0.352, 0.044),
                (0.357, 0.024),
            ],
            36,
            rgb=(0.94, 0.91, 0.85),
            twist=pi,
        )
        for y in (0.278, -0.287):
            p.lip(steel, (0, y, 0), 0.116, 0.007, 0.004, n=32, rgb=gray(0.48))
        for y in (0.183, -0.143):
            p.lip(rubber, (0, y, 0), 0.121, 0.056, 0.009, n=27)
            p.lip(steel, (0, y, 0), 0.124, 0.036, 0.009, n=28, rgb=(0.64, 0.52, 0.38))
            for s in (-1, 1):
                p.soft(brass, (s * 0.133, y, -0.021), (0.021, 0.017, 0.041), 8, 4, gray(0.68), 0.3)
                for a in (0.73, 1.48):
                    direction = (s * sin(a), 0, cos(a))
                    p.disc(brass, V(direction) * 0.125 + V((0, y, 0)), 0.0078, 0.009, 6, axis=direction)
        for y in (-0.35, 0.34):
            p.lip(steel, (0, y, 0), 0.097 if y < 0 else 0.074, 0.016, 0.009, n=32, rgb=gray(0.62))
        p.disc(steel, (0, 0.365, 0), 0.033, 0.046, 14)
        p.disc(brass, (0, 0.395, 0), 0.028, 0.028, 8)
        p.disc(rubber, (0, 0.411, 0), 0.031, 0.076, 12, axis=x_axis)
        p.path(
            steel,
            [
                (0, 0.411, 0),
                (0.083, 0.411, 0),
                (0.129, 0.372, 0),
                (0.147, 0.308, 0),
                (0.147, 0.115, 0.008),
                (0.15, 0.024, 0.016),
                (0.14, -0.33, 0),
                (0.118, -0.382, 0),
                (0.056, -0.402, 0),
                (-0.034, -0.402, 0),
                (-0.094, -0.391, 0),
                (-0.14, -0.366, 0),
                (-0.14, -0.23, -0.025),
            ],
            0.01,
            10,
        )
        for y in (0.393, 0.325, 0.093, -0.055, -0.119):
            p.disc(brass, (0.149 if y < 0.35 else 0.11, y, 0.01), 0.017, 0.026, 8)
        p.disc(brass, (0.166, 0.021, 0.036), 0.023, 0.061, 7, axis=(0, 0, 1))
        pressure_gauge(p, (0.17, 0.024, 0.063))
        p.path(rubber, [(0.14, 0, 0.01), (0.17, 0.01, 0.02), (0.17, 0.02, 0.057)], 0.016, 6)


def body(diver):
    p = Part("DBody" if diver else "MBody")
    dye = canvas if diver else scrubs
    with p.pose(scale=(1, 1, 1) if diver else (0.872, 1, -0.877)):
        skin = cloth(
            p,
            dye,
            [
                (-0.15, 0.151, 0.13, 0, 0),
                (-0.11, 0.227, 0.162, 0, 0.01),
                (-0.03, 0.236, 0.174, 0, 0),
                (0.106, 0.228, 0.161, 0, 0),
                (0.159, 0.216, 0.166, 0, 0),
                (0.242, 0.24, 0.185, 0, -0.013),
                (0.37, 0.263, 0.194, 0, -0.015),
                (0.451, 0.289, 0.178, 0, 0),
                (0.50, 0.29, 0.167, 0, 0),
                (0.551, 0.228, 0.151, 0, 0),
                (0.597, 0.125, 0.129, 0, 0),
                (0.61, 0.084, 0.093, 0, 0),
            ],
            1,
            0.02,
            n=28 if diver else 19,
            m=32 if diver else 22,
        )
        applique(p, skin, rubber, 0.485, 0.515, 0.27, 0.93, n=3, m=21, stitch=diver)
        for s in (-1, 1):
            with p.pose(scale=(s, 1, 1)):
                if diver:
                    path = [
                        (0.205, 0.023, 0.101),
                        (0.193, 0.179, 0.146),
                        (0.188, 0.301, 0.157),
                        (0.184, 0.39, 0.166),
                        (0.174, 0.47, 0.168),
                        (0.171, 0.533, 0.142),
                        (0.172, 0.568, 0.116),
                        (0.178, 0.591, 0.069),
                        (0.184, 0.607, 0.011),
                        (0.194, 0.59, -0.068),
                        (0.193, 0.559, -0.114),
                        (0.188, 0.497, -0.157),
                        (0.181, 0.364, -0.185),
                        (0.165, 0.283, -0.192),
                        (0.15, 0.16, -0.16),
                        (0.158, 0.049, -0.151),
                    ]
                    p.path(rubber, path, 0.044, n=12, flat=0.38)
                    for dx in (-0.033, 0.033):
                        p.path(leather, [(x + dx, y + 0.006, z * 1.04) for x, y, z in path], 0.0026, n=5)
                    clasp = [(0.188, 0.397, 0.183), (0.174, 0.463, 0.182), (0.171, 0.513, 0.161)]
                    p.path(steel, clasp, 0.043, 12, rgb=(0.47, 0.412, 0.362), flat=0.19)
                    for x, y, z in (clasp[0], clasp[2]):
                        p.path(steel, [(x - 0.042, y, z), (x + 0.042, y, z)], 0.004, 6, gray(0.71))
                    for dx in (-0.023, 0.023):
                        p.disc(brass, (0.174 + dx, 0.465, 0.186), 0.006, 0.011, 7, axis=(0, 0.2, 1))
                    p.buckle((0.191, 0.278, 0.175), 0.091, 0.058)
                    p.path(steel, [(0.153, 0.278, 0.176), (0.235, 0.278, 0.176)], 0.005, 6)
                    p.buckle((0.18, 0.365, -0.198), 0.097, 0.064)
                    p.path(
                        rubber,
                        [
                            (0.058, 0.29, 0.194),
                            (0.192, 0.235, 0.159),
                            (0.245, 0.211, 0.081),
                            (0.251, 0.188, -0.037),
                            (0.23, 0.188, -0.09),
                            (0.15, 0.188, -0.164),
                        ],
                        0.029,
                        8,
                        flat=0.41,
                    )
                else:
                    p.path(
                        tape,
                        [(0.265, 0.427, 0.094), (0.222, 0.423, 0.141), (0.157, 0.43, 0.172), (0.01, 0.43, 0.185)],
                        0.02,
                        8,
                        flat=0.31,
                        guide=(0, 0, 1),
                    )
                    p.path(
                        rubber,
                        [
                            (0.131, 0.554, -0.108),
                            (0.132, 0.532, -0.151),
                            (0.192, 0.295, -0.184),
                            (0.092, 0.172, -0.192),
                            (0.122, 0.108, -0.188),
                        ],
                        0.009,
                        6,
                    )
                    p.soft(leather, (0.151, 0.25, -0.167), (0.071, 0.077, 0.034), 10, 6, power=0.34)
                p.soft(leather, (0.238, 0.07, 0.07), (0.07, 0.103, 0.071), 12, 8, power=0.29)
                p.soft(leather, (0.244, 0.117, 0.072), (0.074, 0.061, 0.079), 10, 5, gray(0.68), 0.3)
                p.disc(brass, (0.316, 0.088, 0.07), 0.011, 0.011, 7, axis=x_axis)
        p.lathe(
            rubber,
            (0, 0.08, 0),
            [(-0.052, 0.226, 0.166), (-0.045, 0.252, 0.185), (0.044, 0.252, 0.185), (0.05, 0.231, 0.166)],
            30,
            power=0.79,
        )
        p.soft(steel, (0, 0.08, -0.189), (0.067, 0.041, 0.013), 10, 5, gray(0.67), 0.25)
        p.buckle((0, 0.079, -0.202), 0.098, 0.055, brass, 0.005)
        p.disc(rubber, (0, 0.586, 0), 0.176 if diver else 0.127, 0.076, 28)
        if diver:
            p.lip(steel, (0, 0.6, 0), 0.193, 0.032, 0.022, n=32)
            p.lip(brass, (0, 0.582, 0), 0.194, 0.01, n=32, rgb=gray(0.71))
            air_pack(p)
        else:
            p.disc(flesh, (0, 0.613, 0), 0.083, 0.12, 18)
            p.soft(scrubs, (-0.103, 0.317, -0.201), (0.078, 0.081, 0.017), 10, 6, power=0.3)
            for w, h in ((0.015, 0.057), (0.057, 0.015)):
                p.soft(tape, (-0.103, 0.317, -0.217), (w, h, 0.006), 8, 4, power=0.26)
    return p


def helmet():
    p = Part("DHead")
    p.affine = Matrix.Diagonal((0.90, 0.96, 0.93, 1))
    p.lathe(
        steel,
        (0, 0.02, 0),
        [
            (-0.01, 0.126),
            (0.025, 0.167),
            (0.072, 0.18),
            (0.164, 0.188),
            (0.22, 0.183),
            (0.263, 0.169),
            (0.305, 0.14),
            (0.335, 0.11),
            (0.355, 0.075),
            (0.368, 0.046),
            (0.371, 0.007),
        ],
        36,
        rgb=(0.168, 0.159, 0.155),
    )
    p.lip(rubber, (0, 0.051, 0), 0.184, 0.062, 0.021, n=32)
    p.lip(steel, (0, 0.034, 0), 0.185, 0.018, 0.011, n=32)
    p.lip(brass, (0, 0.086, 0), 0.19, 0.041, 0.017, n=36)
    p.lip(rubber, (0, 0.108, 0), 0.184, 0.011, 0.009, n=32)
    for i in range(16):
        d = V((sin(i * pi / 8), 0, cos(i * pi / 8)))
        p.disc(steel, d * 0.191 + V((0, 0.084, 0)), 0.0078, 0.009, 6, rgb=gray(0.4), axis=d)
    for theta in (0.14, 1.66):
        path = [
            (sin(theta) * 0.19 * cos(a), 0.2 + 0.197 * sin(a), cos(theta) * 0.19 * cos(a))
            for a in [i * pi / 22 for i in range(23)]
        ]
        for x, y, z in (path[0], path[-1]):
            p.path(brass, [(x, 0.082, z), (x, 0.139, z), (x, y, z)], 0.017, 8, flat=0.49, rgb=gray(0.68))
        p.path(brass, path, 0.018, 8, flat=0.34, guide=path[0], rgb=gray(0.81))
    p.soft(steel, (0.028, 0.135, 0.192), (0.037, 0.013, 0.012), 10, 5, rgb=gray(0.56), power=0.31)
    for x in (0.008, 0.048):
        p.disc(brass, (x, 0.135, 0.202), 0.008, 0.009, 7, axis=(0, 0, 1))
    for s in (-1, 1):
        p.disc(brass, (s * 0.178, 0.16, 0), 0.094, 0.047, 20, axis=x_axis)
        p.disc(rubber, (s * 0.201, 0.16, 0), 0.078, 0.032, 20, axis=x_axis)
        p.disc(steel, (s * 0.211, 0.16, 0), 0.065, 0.024, 20, axis=x_axis, rgb=gray(0.5))
        p.disc(brass, (s * 0.224, 0.16, 0), 0.038, 0.017, 9, axis=x_axis)
        p.disc(rubber, (s * 0.225, 0.16, 0), 0.026, 0.028, 16, axis=x_axis)
    with p.pose((0, 0.205, -0.169), (0, 0, -1), scale=(1, 1, 0.84)):
        p.disc(brass, origin, 0.164, 0.088, 20)
        p.disc(rubber, (0, 0.043, 0), 0.142, 0.022, 18)
        p.soft(steel, (0, 0.047, 0), (0.136, 0.028, 0.136), 20, 6, (0.07, 0.15, 0.17))
        p.lip(steel, (0, 0.068, 0), 0.147, 0.025, 0.014, n=32)
        for x in (-0.079, 0, 0.079):
            p.path(brass, [(x, 0.078, z) for z in (-0.117, 0.117)], 0.004, 6)
        p.path(brass, [(-0.143, 0.08, 0), (0.143, 0.08, 0)], 0.005, 6)
        for i in range(12):
            p.disc(steel, (0.154 * sin(i * pi / 6), 0.046, 0.154 * cos(i * pi / 6)), 0.008, 0.012, 6)
    return p


def sleeve(part, diver, fore):
    pad = [
        (-1.209, 0.0001),
        (-1.206, 0.037),
        (-1.193, 0.059),
        (-1.155, 0.078),
        (-1.102, 0.089),
        (-1.064, 0.098),
        (-1.034, 0.099),
        (-0.993, 0.087),
    ]
    if fore:
        pad = [(-1 - y, 0.91 * r) for y, r in reversed(pad)]
    part.lathe(rubber, origin, pad, n=24 if diver else 16, rgb=gray(0.74), twist=pi)
    if fore:
        rows = [
            (-1.07, 0.041, 0.039, 0, 0),
            (-0.934, 0.051, 0.048, 0, 0),
            (-0.8, 0.056, 0.055, 0, 0),
            (-0.56, 0.067, 0.068, 0, 0),
            (-0.42, 0.069, 0.069, 0, 0),
            (-0.31, 0.075, 0.072, 0, 0),
            (-0.12, 0.096, 0.095, 0, 0),
            (0.085, 0.089, 0.092, 0, 0),
            (0.177, 0.065, 0.067, 0, 0),
        ]
    else:
        rows = [
            (-1.18, 0.042, 0.044, 0, 0),
            (-1.051, 0.095, 0.089, 0, 0),
            (-0.89, 0.104, 0.105, 0, 0),
            (-0.62, 0.114, 0.111, 0, 0),
            (-0.401, 0.119, 0.122, 0, 0),
            (-0.165, 0.129, 0.135, 0, 0),
            (0.05, 0.123, 0.127, 0, 0),
            (0.197, 0.105, 0.106, -0.014, 0),
            (0.281, 0.069, 0.081, -0.024, 0),
            (0.323, 0.012, 0.014, -0.033, 0),
        ]
    n, m = (24, 34) if diver else (16, 18)
    mat = canvas if diver else scrubs

    def panel(u, v):
        if fore and ((u < 0.132 or u > 0.91) or (diver and v > 0.48)):
            return rubber
        if not fore and 0.11 < u < 0.417 and 0.586 < v < 0.684:
            return tape
        if not fore and diver and (v < 0.18 or ((u < 0.13 or u > 0.91) and v < 0.44)):
            return rubber
        return mat

    if fore:
        rows = [(-0.39, 0.074, 0.071, 0, 0), *rows[-3:]]
        cloth(part, mat, rows, 2, 0.014, n=18 if diver else 11, m=10, panel=panel)
        part.lathe(
            rubber,
            origin,
            [
                (-1.038, 0.052),
                (-0.95, 0.072),
                (-0.806, 0.084),
                (-0.669, 0.083),
                (-0.486, 0.088),
                (-0.399, 0.099),
                (-0.334, 0.106),
                (-0.295, 0.105),
                (-0.28, 0.092),
                (-0.276, 0.066),
            ],
            n=16,
        )
        bands = [(-0.93, 0.076), (-0.834, 0.084), (-0.75, 0.086), (-0.547, 0.094), (-0.455, 0.098), (-0.327, 0.109)]
        for y, r in bands[:: 1 if diver else 2]:
            part.lip(rubber, (0, y, 0), r, 0.05, 0.009, n=13)
        part.lip(steel, (0, -0.418, 0), 0.102, 0.034, 0.01, n=13, rgb=gray(0.62))
    else:
        skin = cloth(part, mat, rows, 4, 0.027 if diver else 0.016, n=n, m=m, panel=panel)
        for u in (0.125, 0.41667) if diver else (0.125, 0.4375):
            part.path(leather, [skin(u, j / m, extra=0.002) for j in range(1, m)], 0.002, n=4)
        part.path(
            leather, [skin(j / n, 0.802 + 0.048 * sin(tau * j / n), extra=0.004) for j in range(n + 1)], 0.003, n=5
        )
        if diver:
            part.lip(rubber, (0, -0.927, 0), 0.124, 0.107, 0.017, n=24)
            part.lip(leather, (0, -0.908, 0), 0.125, 0.017, 0.004)
            part.lip(rubber, (0, -1.019, 0), 0.112, 0.068, 0.014)
            for i in (0.176, 0.194):
                part.path(leather, [skin(j / n, i, extra=0.003) for j in range(25)], 0.002, n=5)
            part.path(leather, [skin(j / n, 15 / 34, extra=0.003) for j in range(-2, 4)], 0.002, n=5)
            for i in (20, 23):
                part.path(leather, [skin(j / n, i / m, extra=0.002) for j in range(3, 11)], 0.002, n=4)
            for j in range(3, 28):
                if 19 <= j <= 23:
                    continue
                part.path(
                    tape,
                    [skin(0.118, (j + a) / m, extra=0.003) for a in (0.06, 0.64)],
                    0.00093,
                    n=3,
                    rgb=gray(0.41),
                )


def gloved_hand(part):
    part.soft(rubber, (0, -0.055, 0), (0.049, 0.084, 0.067), 14, 9, power=0.72)
    part.soft(rubber, (0.031, -0.072, 0), (0.022, 0.048, 0.048), 11, 7, gray(0.69), 0.49)
    for i in range(4):
        z = (i - 1.5) * 0.029
        length = [0.185, 0.197, 0.191, 0.17][i]
        x = -0.018 + 0.003 * i
        path = [
            (0.012, -0.094, z),
            (0.021, -0.128, z * 1.04),
            (0.012, -length + 0.012, z * 1.1),
            (x, -length, z * 1.1),
            (x - 0.016, -length + 0.008, z * 1.07),
            (x - 0.019, -length + 0.012, z * 1.07),
        ]
        part.path(rubber, path, [0.019, 0.019, 0.016, 0.015, 0.013, 0.0035], n=8)
        part.soft(rubber, (0.029, -0.107, z), (0.012, 0.017, 0.013), 7, 4, rgb=gray(0.54))
    part.path(
        rubber,
        [
            (-0.014, -0.029, -0.031),
            (-0.037, -0.073, -0.066),
            (-0.061, -0.109, -0.066),
            (-0.06, -0.127, -0.043),
            (-0.055, -0.129, -0.034),
        ],
        [0.036, 0.029, 0.023, 0.019, 0.004],
        n=10,
    )


def trouser(part, diver, shin):
    mat = canvas if diver else leather
    if shin:
        rows = [
            (-1.07, 0.067, 0.067, 0, 0),
            (-0.77, 0.093, 0.092, 0, 0),
            (-0.53, 0.105, 0.113, 0, 0),
            (-0.29, 0.116, 0.129, 0, 0.013),
            (-0.1, 0.105, 0.11, 0, 0),
            (0.118, 0.078, 0.073, 0, 0),
        ]
    else:
        rows = [
            (-1.17, 0.071, 0.061, 0, 0),
            (-1, 0.11, 0.119, 0, 0),
            (-0.69, 0.122, 0.125, 0, -0.014),
            (-0.47, 0.128, 0.132, 0, -0.021),
            (-0.13, 0.14, 0.151, 0, 0),
            (0.081, 0.144, 0.146, 0, 0.012),
            (0.176, 0.121, 0.121, 0, 0.016),
        ]
    n, m = (16, 19) if diver else (11, 13)
    cloth(
        part,
        mat,
        rows,
        7.1 if shin else 5.7,
        0.016,
        n=n,
        m=m,
        panel=lambda u, v: rubber if 0.19 < u < 0.275 else mat,
    )
    if shin:
        part.lathe(
            rubber, origin, [(-1.13, 0.082), (-0.811, 0.098), (-0.646, 0.116), (-0.584, 0.117), (-0.556, 0.096)], 16
        )
        part.lip(steel, (0, -0.608, 0), 0.118, 0.041, 0.013, n=16, rgb=gray(0.51))
        part.soft(rubber, (0, 0.018, -0.086), (0.114, 0.23, 0.069), 14, 7, power=0.69)
        for y in (0.075, 0, -0.075):
            part.path(rubber, [(-0.086, y, -0.132), (0, y, -0.152), (0.086, y, -0.132)], 0.016, 6)
    else:
        part.soft(leather, (0.113, -0.417, 0.007), (0.046, 0.206, 0.098), 12, 7, power=0.27)
        part.soft(leather, (0.13, -0.296, 0.007), (0.036, 0.103, 0.106), 10, 5, gray(0.66), 0.29)


def shoe(part):
    part.lathe(
        rubber,
        origin,
        [
            (-0.124, 0.077, 0.156, 0, -0.056),
            (-0.096, 0.101, 0.18, 0, -0.053),
            (-0.069, 0.102, 0.178, 0, -0.056),
            (-0.022, 0.098, 0.165, 0, -0.044),
            (0.014, 0.093, 0.136, 0, -0.014),
            (0.051, 0.092, 0.116, 0, 0.004),
            (0.092, 0.091, 0.099, 0, 0.008),
            (0.111, 0.083, 0.086, 0, 0),
        ],
        15,
        power=0.71,
    )
    part.soft(rubber, (0, -0.115, -0.058), (0.108, 0.018, 0.193), 16, 5, gray(0.47), 0.51)
    part.soft(steel, (0, -0.058, -0.197), (0.089, 0.043, 0.066), 12, 5, gray(0.38), 0.71)
    for y in (0, 0.056):
        part.lip(rubber, (0, y, 0.003), 0.102, 0.033, 0.009, n=16)
        part.soft(brass, (0.103, y, 0.005), (0.013, 0.013, 0.024), 7, 4, power=0.34)
    for i in range(4):
        part.soft(rubber, (0, -0.127, 0.075 - 0.073 * i), (0.084, 0.008, 0.015), 6, 3, gray(0.42), 0.34)


def human_limbs(diver):
    for side, sign in (("L", -1), ("R", 1)):
        for name in ("Arm", "Fore", "Hand", "Thigh", "Shin", "Boot"):
            p = Part(("D" if diver else "M") + name + side)
            scale = (sign, 1, 1) if diver else (0.80 * sign, 1, -0.82)
            with p.pose(scale=scale):
                if name in ("Arm", "Fore"):
                    sleeve(p, diver, name == "Fore")
                elif name in ("Thigh", "Shin"):
                    trouser(p, diver, name == "Shin")
                elif name == "Boot":
                    shoe(p)
                else:
                    gloved_hand(p)
            yield p


def barb(p, points, base, rgb=white, mat=shell, n=8):
    r = [base * max(0.017, (1 - i / (len(points) - 1)) ** 1.25) for i in range(len(points))]
    p.path(mat, points, r, n, rgb=rgb, flat=0.74)


def carapace(p):
    def shell_shape(u, v, i):
        a = tau * u
        girth = max(0.032, sin(pi * v)) ** 0.45
        ribs = 0.027 * sin(v * 13 * pi + abs(sin(a)) * 2.4)
        return (
            0.579 * girth * sin(a) * (1 + ribs),
            (0.466 + ribs) * girth * cos(a) - 0.23 * (1 - v),
            -1.32 + 2.44 * v,
        )

    p.patch(shell, 19, 20, shell_shape, rgb=(0.51, 0.57, 0.53), turn=True)
    for k in range(7):
        z = -1.05 + k * 0.316
        size = (0.73, 0.87, 0.94, 0.99, 1.0, 0.98, 0.845)[k]
        y = -0.078 + 0.173 * sin(pi * k / 6) - 0.162 * (k / 6) ** 3

        def shield(u, v, i=0, size=size, y=y, z=z):
            a = (u - 0.5) * 3.94
            f = abs(sin(a * 0.86))
            center = max(0, 1 - abs(a) * 2.1) ** 3
            flute = 0.028 * sin(15 * a + v * 1.6) ** 6 + 0.008 * sin(35 * a)
            ridge = 0.123 * center + flute
            keel = 0.041 * center * sin(pi * v)
            r = 0.883 + 0.19 * v + 0.036 * sin(pi * v) + 0.051 * v**8
            return (
                size * sin(a) * (0.65 * r + ridge * 0.25),
                y + size * (0.52 * r * cos(a) + ridge + keel + 0.067 * f**5 - 0.076 * (1 - v)),
                z + 0.495 * v - 0.34 * f + 0.027 * sin(a * 13) ** 2,
            )

        def shade(u, v, i):
            s = 0.49 + 0.5 * v + 0.4 * sin(u * 16 * pi) ** 8
            return (s * 0.89, s * 0.97, s)

        p.patch(shell, 40, 6, shield, shade, open_seam=True, turn=True)

        def underside(u, v, i, y=y, shield=shield):
            x, h, d = shield(u, 1)
            r = 1 - v * 0.34
            return (
                x * r,
                h * (1 - v) + y * v - v * (0.027 + 0.085 * sin(17 * pi * u) ** 4),
                d - 0.158 * v - 0.218 * v * v + 0.021 * sin(u * 12 * pi) * sin(v * pi),
            )

        p.patch(shell, 28, 4, underside, (0.68, 0.74, 0.77), open_seam=True, turn=True)
        line = [shield(j / 40, 1) for j in range(41)]
        p.path(tape, line, 0.009 * size, 5, (0.25, 0.32, 0.29))
        for flank in (0, 1):
            anchor = V(shield(0.07 if flank == 0 else 0.93, 0.96))
            s = -1 if flank == 0 else 1
            barb(
                p,
                [
                    anchor,
                    anchor + V((s * 0.092, 0.045, 0)),
                    anchor + V((s * 0.206, 0.144, -0.055)),
                    anchor + V((s * 0.256, 0.216, -0.127)),
                ],
                0.084,
                (0.93, 0.89, 0.72),
            )
            spot = V(shield(0.265 if flank == 0 else 0.735, 0.63))
            barb(
                p,
                [spot - V((0, 0.02, 0)), spot + V((s * 0.044, 0.078, -0.031)), spot + V((s * 0.078, 0.14, -0.121))],
                0.059,
            )
        spine = V(shield(0.5, 0.71))
        barb(
            p,
            [
                spine - V((0, 0.084, 0)),
                spine + V((0.021 * sin(k), 0.072, -0.045)),
                spine + V((0.028 * sin(k), 0.13, -0.126)),
                spine + V((0.039 * sin(k), 0.166 + 0.04 * sin(4 * k), -0.23)),
            ],
            0.088,
        )
        for side in (-1, 1):
            p.path(
                shell,
                [
                    (side * 0.539 * size, y - 0.034, z - 0.22),
                    (side * 0.51 * size, y - 0.266, z - 0.12),
                    (side * 0.321 * size, y - 0.43, z + 0.04),
                    (0, y - 0.48, z + 0.104),
                ],
                [0.109, 0.076, 0.058, 0.031],
                8,
                (0.63, 0.69, 0.66),
            )


def gills(p, side=1):
    for i in range(10):
        a = 0.35 - i * 0.188 + 0.019 * sin(3.51 * i + side)
        width = 0.303 + 0.155 * sin(pi * i / 10) + 0.025 * sin(4.7 * i - side)

        def membrane(u, v, j, a=a, i=i, width=width):
            angle = a + 0.258 * (u - 0.5) - 0.155 * v * v + 0.054 * sin(v * pi)
            wave = 0.024 * sin(6 * pi * u + 0.53 * i) * v + 0.045 * sin(v * pi)
            r = 0.292 + v * (width + wave)
            return (
                0.117 + r * cos(angle),
                -0.109 + 0.893 * r * sin(angle),
                0.93 - 0.184 * v + 0.101 * sin(u * pi) * v + 0.21 * v**4 + wave,
            )

        def tint_gill(u, v, j):
            edge = v**4 + 0.27 * sin(u * pi)
            return (0.61 + 0.39 * v, 0.14 + 0.44 * edge, 0.105 + 0.39 * edge)

        p.patch(tape, 8, 6, membrane, tint_gill, open_seam=True, turn=True)
        for j in (0, 1):
            p.path(
                tape,
                [membrane(j, k / 6, 0) for k in range(7)],
                [0.009, 0.014, 0.013, 0.012, 0.009, 0.008, 0.004],
                5,
                (0.95, 0.58, 0.42),
            )
        p.path(tape, [membrane(j / 8, 1, 0) for j in range(9)], 0.01, 5, (1, 0.92, 0.84))


def crown(p):
    for k, (width, height, depth) in enumerate((
        (0.672, 0.598, 1.07),
        (0.598, 0.483, 1.238),
        (0.555, 0.355, 1.391),
        (0.427, 0.213, 1.492),
        (0.283, 0.073, 1.536),
    )):
        def plate(u, v, i=0, w=width, y=height, z=depth, k=k):
            q = 2 * u - 1
            r = abs(q)
            keel = max(0, 1 - r * 4.3) ** 2
            sweep = w * (0.43 * r**0.72 - 0.23 * r**8)
            groove = 0.022 * sin(27 * q + 2.3 * v + k) + 0.013 * sin(13 * q - 3 * v)
            lip = v**5
            return (
                w * q * (0.87 + 0.13 * v + 0.06 * lip),
                y - sweep + groove + 0.198 * (1 - v) + 0.062 * keel + 0.029 * lip,
                z - w * 0.74 * r**1.65 + 0.042 * keel + groove - 0.22 * (1 - v) + 0.052 * lip,
            )

        def shade(u, v, i):
            light = 0.33 + 0.59 * v + 0.16 * sin(24 * pi * u + 2 * v)
            return (0.83 * light, light, light)

        p.patch(shell, 32, 6, plate, shade, open_seam=True, turn=True)
        edge = [plate(j / 32, 1) for j in range(33)]
        p.path(tape, edge, [0.008 + 0.004 * sin(j * 2.1 + k) for j in range(33)], 4, (0.28, 0.34, 0.31))
        for s in (-1, 1):
            t = V(edge[0 if s < 0 else -1])
            length = 0.184 + 0.04 * sin(k * 3 + s) if k < 3 else 0.085
            barb(p, [
                t - V((0.063 * s, 0.031, -0.024)),
                t,
                t + V((0.43 * length * s, 0.052, -0.028)),
                t + V((length * s, length, -0.141)),
            ], 0.068)



def maw(p):
    with p.pose((0, -0.165, 0.945), axis=(0, -0.467, 0.884)):
        p.lathe(
            shell,
            origin,
            [
                (-0.321, 0.35, 0.406),
                (-0.157, 0.399, 0.48),
                (-0.027, 0.362, 0.456),
                (0.178, 0.304, 0.397),
                (0.341, 0.222, 0.285),
                (0.425, 0.129, 0.143),
                (0.443, 0.029, 0.039),
            ],
            28,
            power=0.91,
        )
    for s in (-1, 1):
        with p.pose(scale=(s, 1, 1)):
            gills(p, s)
            p.path(shell, [
                (0.049, -0.283, 1.427),
                (0.094, -0.095, 1.392),
                (0.254, 0.033, 1.297),
                (0.442, 0.089, 1.068),
                (0.558, 0.211, 0.984),
            ], [0.013, 0.044, 0.071, 0.058, 0.002], 10, flat=0.82)
            p.soft(steel, (0.196, -0.019, 1.287), (0.057, 0.039, 0.036), 12, 6, (0.09, 0.098, 0.083))
            for j in range(3):
                p.soft(
                    brass,
                    (0.182 + 0.073 * j, -0.027 + 0.043 * j, 1.318 - 0.049 * j),
                    (0.013, 0.009, 0.009),
                    8,
                    5,
                    (0.99, 0.53, 0.26),
                )
            for j in range(3):
                x = 0.166 + j * 0.082
                y = -0.301 + j * 0.064
                z = 1.22 - j * 0.077
                reach = 0.64 - 0.102 * j + 0.022 * sin(3.43 * j + s)
                canine = [
                    (x, y, z),
                    (x + 0.018, y - reach * 0.23, z + 0.074),
                    (x + 0.009, y - reach * 0.51, z + 0.136),
                    (x - 0.02, y - reach * 0.76, z + 0.163),
                    (x - 0.055, y - reach * 0.91, z + 0.181),
                    (x - 0.108, y - reach, z + 0.163),
                ]
                barb(p, canine, 0.064 - j * 0.01, n=10)
                p.path(tape, [(a, b, c + 0.045 * (1 - i / 5)) for i, (a, b, c) in enumerate(canine)],
                       [0.01, 0.014, 0.011, 0.009, 0.005, 0.001], 5, (0.36, 0.31, 0.23))
                barb(
                    p,
                    [
                        (x * 0.47, y, z + 0.089),
                        (x * 0.437, y - 0.176, z + 0.167),
                        (x * 0.317, y - 0.36, z + 0.229),
                        (x * 0.148, y - 0.463, z + 0.234),
                    ],
                    0.021,
                    (0.85, 0.62, 0.36),
                    mat=tape,
                    n=6,
                )
            for i in range(3):
                barb(
                    p,
                    [
                        (0.119, 0.066 - i * 0.13, 1.241),
                        (0.091, 0.059 - i * 0.14, 1.367),
                        (0.033, -0.059 - i * 0.144, 1.486),
                        (0.012, -0.194 - i * 0.157, 1.529),
                    ],
                    0.083 - 0.009 * i,
                )
    barb(
        p,
        [(0, 0.357, 1.099), (0, 0.265, 1.246), (0, 0.167, 1.364), (0, -0.026, 1.477), (0, -0.173, 1.51)],
        0.069,
        n=10,
    )


def thorax():
    p = Part("BBody")
    carapace(p)
    maw(p)
    crown(p)
    return p


def arthropod_leg(p, index, side):
    size = [0.137, 0.112, 0.08][index]
    warp = [0.062, -0.076, -0.043][index] + 0.018 * side

    def shaft(u, v, i):
        a = tau * u
        girth = 0.42 + 0.27 * v + 0.25 * sin(v * pi) + 0.106 * cos(a * 3 + v)
        flutes = 0.072 * sin(5 * a + 2.7 * v) + 0.112 * cos(3 * pi * v + a + side) ** 4
        r = (girth + flutes) * size
        return (sin(a) * r + warp * sin(pi * v), -1.013 + 1.018 * v, cos(a) * r * 0.79 + 0.06 * sin(pi * v))

    p.patch(shell, 14, 15, shaft, (0.57, 0.62, 0.57))
    p.soft(shell, origin, (size * 1.14, 0.135, size), 11, 6, (0.61, 0.71, 0.68))
    for k in range(3):
        start = 0.085 + 0.26 * k + 0.035 * sin(2 * k + side + index)

        def ridge(u, v, i, start=start):
            z = start + v * 0.29 + 0.142 * abs(2 * u - 1) + 0.023 * sin(9 * u + side)
            turn = 0.732 + 0.704 * u + 0.076 * sin(4 * z + index)
            x, y, d = shaft(turn, z, 0)
            a = turn * tau
            thick = size * (0.24 * (1 - v) + 0.055 + 0.128 * sin(a * 3 + 0.9 * v) ** 6)
            return (x + thick * sin(a), y, d + thick * cos(a))

        p.patch(shell, 10, 5, ridge, open_seam=True)
        p.path(tape, [ridge(j / 10, 0, 0) for j in range(11)], 0.006, 4, (0.21, 0.24, 0.18))
        a = V(ridge(0.51, 0.21, 0))
        barb(
            p,
            [
                a - V((0.029, 0, 0)),
                a + V((0.042, 0.016, 0.018)),
                a + V((0.092, 0.075, 0.028)),
                a + V((0.129, 0.134, 0.033)),
            ],
            size * 0.285,
            n=6,
        )
    for k in range(4):
        a = V(shaft(0.215, 0.73 + k * 0.071, 0))
        barb(
            p,
            [a - V((0.025, 0, 0)), a + V((0.033, 0.099, 0.009)), a + V((0.082, 0.175, 0.038))],
            size * 0.195,
            mat=shell,
            n=6,
        )
    for i in range(2):
        p.path(
            shell,
            [shaft(0.862 + 0.055 * i, 0.14 + j * 0.081, 0) for j in range(0, 11, 2)],
            [0.01] + [size * 0.099] * 4 + [0.007],
            4,
            (0.97, 0.72, 0.54),
        )


def hook(p, side):
    p.lathe(
        shell,
        origin,
        [
            (-0.147, 0.074, 0.076, 0, 0.069),
            (-0.088, 0.095, 0.134, 0, 0.062),
            (-0.038, 0.108, 0.13, 0, 0.047),
            (0.02, 0.093, 0.092, 0, 0.025),
            (0.071, 0.064, 0.067, 0, 0),
            (0.104, 0.031, 0.036, 0, 0),
        ],
        15,
    )
    for k in (-1, 0, 1):
        lead = 0.34 if k == 0 else 0.265 + 0.024 * side * k
        spread = k * (1 + side * 0.124)
        path = [
            (k * 0.051, -0.047, 0.062),
            (spread * 0.067, -0.035, 0.126),
            (spread * 0.096, -0.048, 0.186),
            (spread * 0.112, -0.089, lead - 0.038),
            (spread * 0.121, -0.16, lead),
            (spread * 0.103, -0.254 + 0.041 * abs(k), lead - 0.012),
        ]
        p.path(shell, path, [0.045, 0.041, 0.035, 0.024, 0.016, 0.001], 9, flat=0.69)
        p.path(tape, [(x, y + 0.024, z) for x, y, z in path[:4]], [0.009, 0.01, 0.008, 0.002], 6, (0.3, 0.34, 0.28))
        barb(p, [(k * 0.062, -0.064, 0.125), (k * 0.07, -0.113, 0.178), (k * 0.067, -0.208, 0.217)], 0.034, n=7)
    barb(
        p,
        [
            (-0.037, -0.014, 0.016),
            (-0.107, -0.049, -0.032),
            (-0.138, -0.124, -0.026),
            (-0.13, -0.166, 0.021),
            (-0.109, -0.187, 0.085),
        ],
        0.078,
        n=8,
    )


def hunter_limbs():
    for side, s in (("L", -1), ("R", 1)):
        for i, name in enumerate(("Arm", "Fore", "Shin", "Claw")):
            p = Part("B" + name + side)
            with p.pose(scale=(s, 1, 1)):
                if name == "Claw":
                    hook(p, s)
                else:
                    arthropod_leg(p, i, s)
            yield p


def medic_face():
    p = Part("MHead")
    p.lathe(
        flesh,
        origin,
        [
            (0.017, 0.026, 0.057, 0, 0.026),
            (0.024, 0.043, 0.071, 0, 0.032),
            (0.047, 0.072, 0.089, 0, 0.016),
            (0.081, 0.087, 0.104, 0, 0.002),
            (0.112, 0.095, 0.114, 0, -0.004),
            (0.136, 0.102, 0.117, 0, -0.008),
            (0.15, 0.101, 0.114, 0, -0.011),
            (0.168, 0.102, 0.113, 0, -0.014),
            (0.184, 0.106, 0.119, 0, -0.012),
            (0.196, 0.107, 0.121, 0, -0.01),
            (0.226, 0.103, 0.119, 0, -0.016),
            (0.245, 0.099, 0.107, 0, -0.015),
            (0.268, 0.081, 0.086, 0, -0.015),
            (0.282, 0.063, 0.071, 0, -0.018),
            (0.294, 0.028, 0.044, 0, -0.016),
        ],
        32,
        power=0.93,
        twist=pi,
    )
    p.lathe(
        flesh,
        origin,
        [
            (0.095, 0.024, 0.016, 0, 0.099),
            (0.113, 0.023, 0.022, 0, 0.109),
            (0.125, 0.015, 0.022, 0, 0.109),
            (0.16, 0.014, 0.018, 0, 0.096),
            (0.196, 0.021, 0.022, 0, 0.086),
        ],
        15,
    )
    for s in (-1, 1):
        with p.pose(scale=(s, 1, 1)):
            p.soft(flesh, (0.105, 0.128, -0.012), (0.023, 0.042, 0.026), 13, 7)
            p.soft(flesh, (0.111, 0.128, 0.004), (0.011, 0.028, 0.012), 9, 7, (0.58, 0.29, 0.21))
            p.soft(tape, (0.041, 0.157, 0.093), (0.024, 0.014, 0.014), 16, 8, rgb=(0.93, 0.98, 1))
            p.soft(scrubs, (0.038, 0.157, 0.106), (0.0095, 0.011, 0.003), 12, 8, (0.33, 0.16, 0.17))
            p.soft(rubber, (0.038, 0.157, 0.109), (0.005, 0.007, 0.002), 10, 6, (0.09, 0.11, 0.14))
            p.soft(tape, (0.036, 0.161, 0.111), (0.002, 0.002, 0.001), 7, 4)
            lid = [
                (0.017, 0.151, 0.105),
                (0.028, 0.161, 0.108),
                (0.038, 0.167, 0.107),
                (0.054, 0.166, 0.101),
                (0.063, 0.161, 0.094),
                (0.071, 0.157, 0.085),
            ]
            p.path(flesh, lid, [0.004, 0.005, 0.006, 0.007, 0.006, 0.003], 7, (0.62, 0.49, 0.42))
            p.path(rubber, [(x, y - 0.003, z + 0.002) for x, y, z in lid], 0.0014, 6, (0.39, 0.31, 0.29))
            p.path(
                flesh,
                [
                    (0.017, 0.151, 0.105),
                    (0.031, 0.144, 0.105),
                    (0.047, 0.144, 0.104),
                    (0.061, 0.149, 0.096),
                    (0.071, 0.157, 0.087),
                ],
                [0.004, 0.006, 0.006, 0.006, 0.004],
                6,
                (0.77, 0.6, 0.54),
            )
            p.path(
                leather,
                [
                    (0.014, 0.188, 0.111),
                    (0.023, 0.189, 0.111),
                    (0.041, 0.185, 0.106),
                    (0.059, 0.181, 0.099),
                    (0.078, 0.173, 0.086),
                    (0.084, 0.158, 0.066),
                ],
                [0.003, 0.005, 0.005, 0.005, 0.003, 0.001],
                7,
                (0.45, 0.31, 0.26),
            )
            p.path(
                tape,
                [
                    (0.08, 0.099, 0.082),
                    (0.099, 0.119, 0.047),
                    (0.106, 0.152, 0.006),
                    (0.109, 0.136, -0.038),
                    (0.108, 0.083, -0.021),
                    (0.087, 0.073, 0.047),
                ],
                0.004,
                6,
            )

    def mask(u, v, i):
        a = (u - 0.5) * 2.59
        ridge = 0.005 * sin(5 * pi * v)
        arc = cos(0.89 * a)
        return (
            0.096 * sin(a),
            0.024 + 0.043 * (1 - arc) + v * (0.119 * arc + 0.034 * (1 - arc)),
            0.022 + (0.101 + ridge + 0.012 * v) * cos(a) + 0.008 * (1 - abs(u - 0.5) * 2) ** 9,
        )

    p.patch(tape, 21, 13, mask, (0.69, 0.91, 0.94), open_seam=True)
    for h in (0.014, 0.26, 0.56, 0.915, 1):
        p.path(tape, [mask(j / 20, h, 0) for j in range(21)], 0.0018, 5, (0.63, 0.93, 0.97))
    p.soft(leather, (0, 0.224, -0.029), (0.119, 0.097, 0.136), 18, 10, (0.41, 0.26, 0.23))
    p.soft(leather, (0.014, 0.14, -0.132), (0.094, 0.094, 0.084), 16, 9, (0.38, 0.23, 0.19))
    for sign in (-1, 1):
        with p.pose(scale=(sign, 1, 1)):
            for j in range(6):
                f = j / 5
                p.path(
                    leather,
                    [
                        (0, 0.243 + 0.068 * f, 0.086 - 0.122 * f),
                        (0.031, 0.248 + 0.055 * f, 0.09 - 0.122 * f),
                        (0.059, 0.235 + 0.052 * f, 0.086 - 0.136 * f),
                        (0.088, 0.216 + 0.047 * f, 0.065 - 0.157 * f),
                        (0.107, 0.173 + 0.054 * f, 0.036 - 0.13 * f),
                        (0.099, 0.118 + 0.053 * f, -0.026 - 0.13 * f),
                        (0.076, 0.067 + 0.056 * f, -0.086 - 0.087 * f),
                    ],
                    [0.017, 0.018, 0.019, 0.019, 0.017, 0.014, 0.005],
                    7,
                    (0.44, 0.32, 0.28),
                )
            for j in range(3):
                barb(
                    p,
                    [
                        (0.078, 0.221, 0.065),
                        (0.094, 0.181, 0.068 + j * 0.005),
                        (0.092, 0.136, 0.066 + j * 0.006),
                        (0.107, 0.081, 0.062 + j * 0.003),
                        (0.101, 0.025, 0.089),
                    ],
                    0.009,
                    (0.31, 0.19, 0.15),
                    mat=leather,
                    n=6,
                )
    return p


def validate(parts):
    required = {head + "Body" for head in "DMB"} | {"DHead", "MHead"}
    for prefix in "DMB":
        kinds = ["Arm", "Fore", "Shin"] + (["Claw"] if prefix == "B" else ["Hand", "Thigh", "Boot"])
        required.update(prefix + kind + side for side in "LR" for kind in kinds)
    if {p.name for p in parts} != required or len(parts) != len(required):
        raise ValueError("Invalid cast rig")
    for p in parts:
        if len(p.uv) != 8 * len(p.quads) or not all(0 <= u <= 1 for u in p.uv):
            raise ValueError("Invalid UVs on " + p.name)
        if not p.points or not all(-2 < v < 2 for point in p.points for v in point):
            raise ValueError("Invalid dimensions on " + p.name)


def rig():
    return [
        body(True),
        helmet(),
        *human_limbs(True),
        thorax(),
        *hunter_limbs(),
        body(False),
        medic_face(),
        *human_limbs(False),
    ]


def generate():
    from surfaces import atlas

    material = start()
    with tempfile.TemporaryDirectory() as directory:
        atlas(material, directory)
    parts = rig()
    validate(parts)
    output = HERE / "cast.glb"
    export(parts, material, output)
    print(f"{len(parts)} meshes, {sum(2 * len(p.quads) for p in parts)} triangles, {output.stat().st_size} bytes")


if __name__ == "__main__":
    generate()
