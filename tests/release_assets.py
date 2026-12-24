"""Run with python -B -X utf8 tests/release_assets.py. Never opens a package or a live workspace."""
import ast
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))


class DesktopRelease(unittest.TestCase):
    def test_versions(self):
        app = json.loads((ROOT / "package.json").read_text("utf8"))
        lock = json.loads((ROOT / "package-lock.json").read_text("utf8"))
        self.assertEqual(app["version"], "0.8.0")
        self.assertEqual(lock["version"], app["version"])
        self.assertEqual(lock["packages"][""]["version"], app["version"])
        for os in ("Windows", "macOS"):
            guide = (ROOT / "docs" / f"使用说明-{os}.txt").read_text("utf-8-sig")
            self.assertIn("v" + app["version"], guide.splitlines()[0])
            self.assertIn("720p", guide)
            self.assertIn("静音", guide)

    def test_targets(self):
        for platform in ("windows", "macos"):
            with self.subTest(platform=platform):
                content = (ROOT / "scripts" / f"pack-{platform}.py").read_text("utf8")
                tree = ast.parse(content)
                calls = [ast.unparse(n.func) for n in ast.walk(tree) if isinstance(n, ast.Call)]
                self.assertIn("video_assets", calls)
                self.assertIn("check_build", calls)
                self.assertNotIn("shiju-engine-v05", content)
                self.assertNotIn("music.py", content)
                if platform == "macos":
                    self.assertIn("mac_python_mode", calls)

    def test_video_assets(self):
        from portable_assets import video_assets
        files = dict(video_assets(ROOT))
        self.assertEqual(sum(k.startswith("engine/") for k in files), 30)
        self.assertEqual(sum(k.endswith(".webp") for k in files), 6)
        self.assertEqual(sum(k.endswith(".m4a") for k in files), 3)
        for key in ("studio.glsl", "qa_check.py", "audio_track.py", "server.py"):
            self.assertIn("engine/" + key, files)
        for key in ("app/public/brand.svg", "app/public/brand-mark.svg"):
            self.assertIn(key, files)
        for dest, source in files.items():
            self.assertTrue(source.is_file() and source.stat().st_size > 0)
            self.assertTrue(dest.startswith(("engine/", "app/public/")))
            self.assertFalse({"jobs", ".data", "..", "data"}.intersection(Path(dest).parts))
            self.assertNotIn(source.suffix, {".sqlite", ".key", ".db", ".log", ".env"})

    def test_mac_executable(self):
        from portable_assets import mac_python_mode
        root = "lib/python3.14/site-packages/imageio_ffmpeg/binaries/"
        self.assertEqual(mac_python_mode(Path(root + "ffmpeg-macos-aarch64-v7.1")), 0o755)
        self.assertEqual(mac_python_mode(Path(root + "README.md")), 0o644)
        self.assertEqual(mac_python_mode(Path("bin/python3.14")), 0o755)
        self.assertEqual(mac_python_mode(Path("lib/ffmpeg-macos-example")), 0o644)


if __name__ == "__main__":
    unittest.main()
