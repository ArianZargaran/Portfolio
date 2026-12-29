import hashlib
import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "verify_public_locks", Path(__file__).with_name("verify_public_locks.py")
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PublicLocksTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / "public/hotspots").mkdir(parents=True)
        self.asset = self.root / "public/hotspots/hover.webp"
        self.asset.write_bytes(b"approved")
        self.manifest = {
            "version": 1,
            "protectedDirectories": ["public/hotspots"],
            "protectedExtensions": [".webp"],
            "files": {
                "public/hotspots/hover.webp": {
                    "sha256": hashlib.sha256(b"approved").hexdigest()
                }
            },
        }

    def tearDown(self):
        self.tmp.cleanup()

    def test_unchanged(self):
        self.assertEqual(module.verify(self.root, self.manifest), [])

    def test_changed(self):
        self.asset.write_bytes(b"changed")
        self.assertEqual(
            module.verify(self.root, self.manifest),
            ["changed: public/hotspots/hover.webp"],
        )

    def test_deleted(self):
        self.asset.unlink()
        self.assertEqual(
            module.verify(self.root, self.manifest),
            ["missing: public/hotspots/hover.webp"],
        )

    def test_added(self):
        (self.root / "public/hotspots/new.webp").write_bytes(b"new")
        self.assertEqual(
            module.verify(self.root, self.manifest),
            ["unexpected asset: public/hotspots/new.webp"],
        )


if __name__ == "__main__":
    unittest.main()
