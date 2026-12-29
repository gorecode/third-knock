import unittest
from copy import copy

from cast import Part, canvas, gills, rig, shell, tape, validate
from surfaces import tile


class RigValidation(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.parts = rig()

    def test_articulated_cast(self):
        validate(self.parts)
        self.assertEqual(len(self.parts), 37)
        for part in self.parts:
            self.assertTrue(part.quads, part.name)
            self.assertEqual(len(part.colors), 4 * len(part.points))
            if part.name[1:-1] in ("Arm", "Fore", "Thigh", "Shin"):
                ys = [v.y for v in part.points]
                self.assertLessEqual(min(ys), -0.99, part.name)
                self.assertGreaterEqual(max(ys), 0.0, part.name)

    def test_diver_elbow_has_raised_cuff_on_both_sides(self):
        for name in ("DArmL", "DArmR"):
            arm = next(p for p in self.parts if p.name == name)
            rim = [(x,z) for x,y,z in arm.points if -.982 < y < -.855 and x*x+z*z > .122**2]
            self.assertGreaterEqual(len(rim), 36)
            self.assertTrue(min(x for x,z in rim)<-.12 and max(x for x,z in rim)>.12)

    def test_elbow_lining_covers_both_ends_of_each_joint(self):
        from mathutils.bvhtree import BVHTree
        checked = 0
        for part in self.parts:
            if part.name[1:-1] not in ("Arm", "Fore") or part.name[0] not in "DM":
                continue
            tree = BVHTree.FromPolygons(part.points, part.quads)
            fore = part.name[1:-1] == "Fore"
            axis = -1 if fore else 1
            for x in (-0.028, -0.009, 0.006, 0.028):
                for z in (-0.022, -0.005, 0.016):
                    start = (x, 0.32 if fore else -1.32, z)
                    point, normal, _, _ = tree.ray_cast(start, (0, axis, 0), 0.295)
                    self.assertIsNotNone(point, (part.name, start))
                    self.assertLess(normal.y * axis, -0.15)
                    checked += 1
        self.assertEqual(checked, 96)

    def test_hunter_has_pale_plate_edges_and_separate_fangs(self):
        body = next(p for p in self.parts if p.name == "BBody")
        for side in (-1, 1):
            rim = set()
            for i, face in enumerate(body.quads):
                u, v = body.uv[i * 8:i * 8 + 2]
                if int(u * 3) + 3 * int(v * 3) == tape:
                    rim.update(j for j in face if body.points[j].x * side > 0.18
                               and body.points[j].y > 0.17 and body.points[j].z > 1.0)
            self.assertGreater(len(rim), 35)
            tips = [side*x for x, y, z in body.points if side*x > 0 and y < -0.84 and z > 1.2]
            self.assertTrue(tips)
            self.assertGreater(min(tips), 0.03)

    def test_gills_fade_from_coral_to_pale_tips(self):
        fan = Part("Gills")
        gills(fan)
        colors = list(zip(*[iter(fan.colors)] * 4))
        self.assertGreater(sum(r > 2 * b for r, g, b, a in colors), 40)
        self.assertGreater(sum(b > 0.76 for r, g, b, a in colors), 40)

    def test_asymmetric_legs_retain_claw_contact(self):
        parts = {p.name: p.points for p in self.parts}
        for kind in ("Arm", "Fore", "Shin", "Claw"):
            left, right = (parts["B" + kind + side] for side in "LR")
            self.assertGreater(sum(abs(a.x + b.x) > 0.01 for a, b in zip(left, right)), 20, kind)
        for side in "LR":
            claw = parts["BClaw" + side]
            self.assertTrue(any(x*x + (y + 0.254)**2 + (z - 0.328)**2 < 0.003**2 for x, y, z in claw))
            self.assertGreater(min(v.y for v in claw), -0.26)

    def test_shell_grain_runs_lengthwise(self):
        _, normals, orm = tile(shell)
        self.assertTrue(69 < orm[:, :, 1].mean() < 89, orm[:, :, 1].mean())
        self.assertGreater(normals[:, :, 0].std(), normals[:, :, 1].std() * 1.2)

    def test_wet_canvas_has_worn_matte_patches(self):
        _, _, orm = tile(canvas)
        roughness = orm[:, :, 1]
        self.assertLess(roughness.mean(), 94)
        self.assertGreater((roughness > 130).mean(), 0.035)

    def test_missing_or_duplicate_body(self):
        with self.assertRaisesRegex(ValueError, "Invalid cast rig"):
            validate(self.parts[1:])
        with self.assertRaisesRegex(ValueError, "Invalid cast rig"):
            validate(self.parts + self.parts[:1])

    def test_atlas_bounds_and_corner_count(self):
        p = copy(self.parts[0])
        for bad in ([1.1, *p.uv[1:]], p.uv[:-1]):
            p.uv = bad
            with self.assertRaisesRegex(ValueError, "Invalid UVs on DBody"):
                validate([p, *self.parts[1:]])

    def test_empty_or_misscaled_part(self):
        p = copy(self.parts[0])
        for bad in ([], [(0, 0, 100), *p.points[1:]]):
            p.points = bad
            with self.assertRaisesRegex(ValueError, "Invalid dimensions on DBody"):
                validate([p, *self.parts[1:]])


if __name__ == "__main__":
    unittest.main()
