import unittest
from copy import copy

from cast import rig, validate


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
