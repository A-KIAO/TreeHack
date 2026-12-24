"""跨平台组装 macOS（Apple Silicon）候选体验包。

这不是在 macOS 上做构建或验收：它把已经在本机生成的 Next standalone、
macOS 版 Node/Python 运行时、macOS 轮子和原样 wechat-reader 放进同一个 ZIP。
必须在 Mac 上用解压后的包复验后，才能把该平台称为已验证。
"""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import argparse
import datetime
import json
import shutil
import struct
import sys

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--arch", choices=["arm64", "x64"], required=True)
parser.add_argument("--build", required=True, help="与 pack-windows 相同的独立构建目录")
parser.add_argument("--reader", required=True, help="原样 wechat-reader 目录")
parser.add_argument("--node", required=True, help="解压的 macOS Node 目录（含 bin/node）")
parser.add_argument("--python", required=True, help="解压的 macOS Python 目录（含 bin/python3.14）")
parser.add_argument("--sharp", required=True, help="macOS node_modules/@img 目录（含 sharp-darwin-*）")
parser.add_argument("--out", help="输出 ZIP；默认 dist/拾句Studio-macOS-<arch>-v0.7.0.zip")
args = parser.parse_args()

if args.arch != "arm64":
    raise SystemExit("当前只组装了 Apple Silicon（arm64）资产；Intel Mac 尚无可用轮子。")
build = Path(args.build).resolve()
reader = Path(args.reader).resolve()
node_dir = Path(args.node).resolve()
python_dir = Path(args.python).resolve()
sharp_dir = Path(args.sharp).resolve()
out = (
    Path(args.out).resolve()
    if args.out
    else root / "dist" / ("拾句Studio-macOS-" + args.arch + "-v0.7.0.zip")
)
standalone = build / ".next" / "standalone"
node_bin = node_dir / "bin" / "node"
python_bin = python_dir / "bin" / "python3.14"
for path in (
    standalone / "server.js",
    build / ".next" / "static",
    reader / "wx.py",
    reader / "LICENSE",
    node_bin,
    python_bin,
    python_dir / "lib" / "libpython3.14.dylib",
):
    if not path.exists():
        raise FileNotFoundError(path)
for name in ("sharp-darwin-arm64", "sharp-libvips-darwin-arm64"):
    if not (sharp_dir / name).is_dir():
        raise FileNotFoundError(sharp_dir / name)
if out.exists() or out.with_suffix(".partial").exists():
    raise FileExistsError("已有同名包或未完成的文件，请先保留并移开原文件。")

# Unix 权限在 Windows 解压时不被保留；写 ZIP 时显式设置，macOS Archive Utility 才会给出可执行位。
EXEC = 0o755


def files(base):
    if not base.is_dir():
        raise FileNotFoundError(base)
    for file in base.rglob("*"):
        if file.is_file() and not file.is_symlink():
            parts = file.relative_to(base).parts
            if "__pycache__" in parts or file.suffix in {".pyc", ".map", ".log"}:
                continue
            yield file, parts


def clean(file):
    contents = file.read_bytes()
    if file.suffix in {".js", ".json", ".html", ".txt", ".css"}:
        # Next 的 RSC 键里带构建绝对路径；在两侧一致替换，和 Windows 包相同。
        for path in (str(build), build.as_posix(), str(root), root.as_posix()):
            for prefix in (json.dumps(path, ensure_ascii=False)[1:-1], path):
                contents = contents.replace(prefix.encode(), b"C:/Shiju")
        if file.name == "server.js":
            contents = contents.replace(
                b"process.env.HOSTNAME || '0.0.0.0'", b"'127.0.0.1'"
            )
        if b"OneDrive" in contents or "黑客松比赛".encode() in contents:
            raise ValueError(f"发现本机路径 {file}")
    return contents


def engine_asset(name):
    # v0.6.4 起恢复原引擎自带的程序合成配乐（music.py）；不再改成无声版本。
    return root / ".data" / "shiju-engine-v05" / name


START_COMMAND = """#!/bin/bash
cd "$(dirname "$0")" || exit 1
if [ ! -f app/node ] || [ ! -f start.cjs ]; then
  echo "未找到 app/node 或 start.cjs，请重新完整解压。"
  read -r -p "按回车关闭…" _
  exit 1
fi
./app/node start.cjs
"""

CONNECT_COMMAND = """#!/bin/bash
cd "$(dirname "$0")" || exit 1
if [ ! -f wechat-reader/install.sh ]; then
  echo "未找到随包 wechat-reader，请重新完整解压。"
  read -r -p "按回车关闭…" _
  exit 1
fi
echo "即将运行随包 wechat-reader 的 macOS 安装向导。"
echo "它会说明第三方读取本机微信数据的授权与风控要求；可能重启并重新登录微信。"
echo "请本人阅读每一步并确认后再继续。不想连接请直接关闭此窗口。"
echo
bash wechat-reader/install.sh
status=$?
if [ $status -ne 0 ]; then
  echo "安装没有完成。可把窗口里的脱敏报错发给 Kiao；不要发送密钥或聊天原文。"
  read -r -p "按回车关闭…" _
fi
exit $status
"""

out.parent.mkdir(exist_ok=True)
temp = out.with_suffix(".partial")
stamp = datetime.datetime.now().timetuple()[:6]


def add(z, dest, data, mode=0o644):
    if isinstance(data, Path):
        data = data.read_bytes()
    if isinstance(data, str):
        data = data.encode("utf-8")
    path = "Shiju-Studio/" + dest
    if len(path) > 205:
        raise ValueError("解压路径过长 " + dest)
    info = ZipInfo(path, stamp)
    info.create_system = 3
    info.external_attr = (mode & 0xFFFF) << 16
    info.compress_type = ZIP_DEFLATED
    z.writestr(info, data)


with ZipFile(temp, "x", compression=ZIP_DEFLATED, compresslevel=4) as z:
    add(z, "启动拾句.command", START_COMMAND, EXEC)
    add(z, "连接微信.command", CONNECT_COMMAND, EXEC)
    add(z, "先读我.txt", root / "docs" / "使用说明-macOS.txt")
    add(z, "电脑端快速上手.md", root / "docs" / "拾句Studio-电脑端快速上手.md")
    add(z, "start.cjs", root / "scripts" / "start-portable.cjs")
    add(z, "licenses/node-LICENSE.txt", node_dir / "LICENSE")
    add(
        z,
        "licenses/python-LICENSE.txt",
        python_dir / "lib" / "python3.14" / "LICENSE.txt",
    )
    add(z, "app/node", node_bin, EXEC)
    add(z, "python/bin/python3.14", python_bin, EXEC)
    add(z, "python/lib/libpython3.14.dylib", python_dir / "lib" / "libpython3.14.dylib")

    for file, parts in files(python_dir):
        dest = "python/" + "/".join(parts)
        if dest in {"python/bin/python3.14", "python/lib/libpython3.14.dylib"}:
            continue
        mode = EXEC if len(parts) > 1 and parts[0] == "bin" else 0o644
        add(z, dest, file, mode)

    for file, parts in files(standalone):
        if parts[0] not in {".next", "node_modules", "package.json", "server.js"}:
            continue
        if file.name.startswith(".env") or "cache" in parts:
            continue
        if file.suffix in {".sqlite", ".db", ".pem", ".key"}:
            continue
        if "sharp-win32-x64" in parts:
            continue
        add(z, "app/" + "/".join(parts), clean(file) if parts[0] != "node_modules" else file)
    for file, parts in files(build / ".next" / "static"):
        add(z, "app/.next/static/" + "/".join(parts), clean(file))
    add(z, "app/public/creative-flow.svg", root / "public" / "creative-flow.svg")
    add(z, "app/src/modules/creation/examples.json", root / "src" / "modules" / "creation" / "examples.json")
    for name in ("messages", "assets", "topics", "script", "result"):
        add(z, f"app/mocks/{name}.json", root / f"mocks/{name}.json")

    for name in ("sharp-darwin-arm64", "sharp-libvips-darwin-arm64"):
        for file, parts in files(sharp_dir / name):
            add(z, "app/node_modules/@img/" + name + "/" + "/".join(parts), file)

    for name in (
        "director.py",
        "themes.py",
        "stage.py",
        "render.py",
        "music.py",
        "server.py",
        "self_check.py",
        "requirements.txt",
        "index.html",
        "weekly.json",
        "focus.json",
    ):
        add(z, "engine/" + name, engine_asset(name))

    for name in ("wechat-export.json", "messages.json", "assets.json", "wechat-reader.json"):
        add(z, "练习样例/" + name, root / "mocks" / "import" / name)
    for file, parts in files(reader):
        mode = EXEC if file.suffix == ".sh" or file.suffix == ".py" else 0o644
        add(z, "wechat-reader/" + "/".join(parts), file, mode)

with ZipFile(temp) as z:
    if z.testzip():
        raise ValueError("ZIP 校验失败")
    required = (
        "Shiju-Studio/wechat-reader/wx.py",
        "Shiju-Studio/连接微信.command",
        "Shiju-Studio/电脑端快速上手.md",
        "Shiju-Studio/app/.next/server/app/api/materials/wechat/route.js",
    )
    missing = [name for name in required if name not in z.namelist()]
    if missing:
        raise ValueError("包内缺少微信历史读取模块: " + ", ".join(missing))
    for path in z.namelist():
        if any(
            x in path
            for x in (
                "/jobs/",
                "/.data/",
                "/.env",
                "/.git/",
                "/workbench.sqlite",
                "/studio.sqlite",
                "/.local-backups/",
            )
        ):
            raise ValueError(path)
    executable = [n for n in z.namelist() if n.endswith(".command")]
    for name in executable:
        if z.getinfo(name).external_attr >> 16 & 0o111 != 0o111:
            raise ValueError("命令文件不可执行 " + name)
    print(len(z.namelist()), "files")
temp.rename(out)
print(out, round(out.stat().st_size / 1048576, 1), "MiB")
