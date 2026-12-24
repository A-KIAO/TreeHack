"""Shared desktop release checks. No archive creation or live workspace access."""
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / "package.json").read_text("utf8"))["version"]


def check_build(build):
    standalone = build / ".next/standalone"
    package = json.loads((standalone / "package.json").read_text("utf8"))
    if package.get("version") != VERSION or package.get("name") != "fde-content-workbench":
        raise ValueError(f"请重新构建拾句 v{VERSION}，不能复用旧工作台。")
    if not (standalone / "server.js").is_file() or not (build / ".next/static").is_dir():
        raise FileNotFoundError("缺少 standalone 或静态资源。")
    if (standalone / ".next/BUILD_ID").read_bytes() != (build / ".next/BUILD_ID").read_bytes():
        raise ValueError("服务端与静态资源来自不同构建。")


def video_assets(root):
    # Read the same allowlists as engine:setup and the UI. No directory walk over .data.
    script = """
      import {motionFiles} from './scripts/engine-v07.mjs';
      import {themes} from './src/modules/video/styles.ts';
      if (process.versions.node.split('.')[0] !== '24') throw Error('需要 Node 24');
      console.log(JSON.stringify({motionFiles,themes}));
    """
    manifest = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", script], cwd=root, encoding="utf8",
    ))
    engine = root / ".data/shiju-engine-v07"
    result = {
        "app/public/creative-flow.svg": root / "public/creative-flow.svg",
        "app/public/brand.svg": root / "public/brand.svg",
        "app/public/brand-mark.svg": root / "public/brand-mark.svg",
    }
    for name in manifest["motionFiles"]:
        if Path(name).name != name or Path(name).suffix not in {
            ".py", ".glsl", ".m4a", ".html", ".json", ".txt"
        }:
            raise ValueError(f"非法引擎文件名 {name}")
        result["engine/" + name] = engine / name
    for theme in manifest["themes"]:
        if not theme.replace("_", "").isalnum():
            raise ValueError("非法风格标识")
        name = f"public/video-styles/{theme}.webp"
        result["app/" + name] = root / name
    for name, path in result.items():
        if path.is_symlink() or path.resolve() != path or not path.is_file() or not path.stat().st_size:
            raise FileNotFoundError(f"视频资源缺失、为空或路径异常 {name}")
    if "'version': '0.7'" not in result["engine/server.py"].read_text("utf8"):
        raise ValueError("需要 Motion 0.7 本机副本。")
    return result.items()


def check_dependencies(site, assets):
    requirements = dict(assets)["engine/requirements.txt"].read_text("utf8")
    for line in requirements.splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        name, version = line.split("==")
        pattern = name.lower().replace("-", "_") + "-*.dist-info"
        versions = list(site.glob(pattern))
        if len(versions) != 1 or versions[0].name.lower() != pattern.replace("*", version):
            raise ValueError(f"视频运行库与引擎不匹配，需要 {line}")
    if not (site / "glcontext").is_dir():
        raise FileNotFoundError("缺少 glcontext")
    binaries = list((site / "imageio_ffmpeg/binaries").glob("ffmpeg-*"))
    if len(binaries) != 1 or not binaries[0].is_file() or not binaries[0].stat().st_size:
        raise FileNotFoundError("缺少唯一的 FFmpeg 可执行文件。")
    return binaries[0]


def mac_python_mode(relative):
    ffmpeg = relative.parent.as_posix().endswith("/imageio_ffmpeg/binaries") and relative.name.startswith("ffmpeg-")
    return 0o755 if relative.parts[0] == "bin" or ffmpeg else 0o644
