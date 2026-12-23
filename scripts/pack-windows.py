"""Package the verified local Windows x64 runtime and a clean Next standalone build."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import shutil
import sys
import struct

root = Path(__file__).resolve().parents[1]
build = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root
out = root / "dist" / "拾句Studio-Windows-x64-v0.5.zip"
standalone = build / ".next" / "standalone"
python = Path(sys.base_prefix)
node = Path(shutil.which("node.exe"))
deps = root / ".data" / "engine-venv" / "Lib" / "site-packages"
if sys.platform != "win32" or sys.version_info[:2] != (3,14) or struct.calcsize("P")!=8:
    raise RuntimeError("使用与已验证环境一致的 Python 3.14 x64 打包。")
engine = root / ".data" / "shiju-engine-v05"
names = ("director.py","themes.py","stage.py","render.py","music.py","server.py","self_check.py","requirements.txt","index.html","weekly.json","focus.json")
guide = """拾句 Studio · Windows 64 位队内体验
请将压缩包完整解压到可写的本地短路径，例如 D:\\Shiju。保留文件夹内的所有文件。
双击“启动拾句.cmd”，浏览器将自动打开。启动窗口需要保持开启，使用结束后在窗口按回车退出。
若浏览器没有自动打开，请复制“工作台已就绪”后面的地址。每次启动的端口可能不同。
遇到系统拦截，请先联系 Kiao 核对来源和报错。请勿关闭安全防护。

第一次体验可以直接进“视频中心”选择旁白文字或画面文字，预览分镜后生成视频。
“智能选题”里也能选择创作案例，查看原版分镜，核对后采纳并保存。修改这类草稿后需要复审。
等待生成完成，再下载视频、封面和待审核发布单。“作品记录”保留各版成片、原稿和出处。
草稿及已归档的作品在 data 目录，渲染中间文件在 engine/jobs。请留出空间，重要成果另行下载备份。
如需换机或更新版本，请退出后保留旧目录。不要把已经用过的整个文件夹发给别人。
每个人使用独立的本机数据。转发演示请使用最初收到的 ZIP。

此版使用模拟群聊及团队课程节选，未连接真实群。自带本机运行环境，无需 Git、Node 或 Python 安装。
离线样例和本地渲染不需要密钥。仅在想调用 AI 时输入自己的密钥，核对内容和费用后再确认。
使用较新的 Edge 或 Chrome。出片需要可用的显卡驱动、OpenGL 3.3 及中文字体。当前配乐无人声。
仅供队内测试，成片请先审核。遇到问题请记下步骤和错误提示，反馈时不要附上密钥或原始聊天。
"""
launcher = """@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0"
if not exist "app\\node.exe" (
 echo Please extract the entire ZIP first.
 pause
 exit /b 1
)
"app\\node.exe" "start.cjs"
if errorlevel 1 pause
popd
"""
def files(base):
    if not base.is_dir():
        raise FileNotFoundError(base)
    for file in base.rglob("*"):
        if file.is_file() and not file.is_symlink():
            parts=file.relative_to(base).parts
            if "__pycache__" in parts or file.suffix in {".pyc",".map",".log"}:
                continue
            yield file,parts

def clean(file):
    contents=file.read_bytes()
    if file.suffix in {".js",".json",".html",".txt",".css"}:
        # Next uses absolute build paths as matching RSC keys. Keep both sides identical.
        for path in (str(build),build.as_posix(),str(root),root.as_posix()):
            for prefix in (json.dumps(path,ensure_ascii=False)[1:-1],path):
                contents=contents.replace(prefix.encode(),b"C:/Shiju")
        if file.name=="server.js":
            contents=contents.replace(b"process.env.HOSTNAME || '0.0.0.0'",b"'127.0.0.1'")
        if b"OneDrive" in contents or "黑客松比赛".encode() in contents:
            raise ValueError(f"发现本机路径 {file}")
    return contents

out.parent.mkdir(exist_ok=True)
temp=out.with_suffix(".partial")
with ZipFile(temp,"w",compression=ZIP_DEFLATED,compresslevel=2) as z:
    def add(dest,data):
        if isinstance(data,Path):
            data=data.read_bytes()
        if isinstance(data,str):
            data=data.encode("utf-8")
        path="Shiju-Studio/"+dest
        if len(path)>205:raise ValueError("解压路径过长 "+dest)
        z.writestr(path,data)

    add("启动拾句.cmd",launcher.replace("\n","\r\n"))
    add("先读我.txt","\ufeff"+guide.replace("\n","\r\n"))
    add("start.cjs",root/"scripts/start-portable.cjs")
    add("app/node.exe",node)
    for file,parts in files(standalone):
        if parts[0] not in {".next","node_modules","package.json","server.js"}:continue
        if file.name.startswith(".env") or "cache" in parts or file.suffix in {".sqlite",".db",".pem",".key"}:continue
        add("app/"+"/".join(parts),clean(file) if parts[0]!="node_modules" else file)
    for file,parts in files(build/".next/static"):
        add("app/.next/static/"+"/".join(parts),clean(file))
    add("app/public/creative-flow.svg",root/"public/creative-flow.svg")
    add("app/src/modules/creation/examples.json",root/"src/modules/creation/examples.json")
    for name in ("messages","assets","topics","script","result"):
        add(f"app/mocks/{name}.json",root/f"mocks/{name}.json")
    for name in names:add("engine/"+name,engine/name)
    for name in ("LICENSE.txt","python.exe","python3.dll","python314.dll","vcruntime140.dll","vcruntime140_1.dll"):
        add("python/"+name,python/name)
    add("python/python314._pth","DLLs\r\nLib\r\nLib\\site-packages\r\n..\\engine\r\n")
    for f in (python/"DLLs").iterdir():
        if f.suffix.lower() in (".pyd",".dll") and not f.name.startswith(("_test","_tkinter","tcl","tk9")):
            add("python/DLLs/"+f.name,f)
    for file,parts in files(python/"Lib"):
        if parts[0] in {"site-packages","ensurepip","venv","idlelib","test","tkinter","turtledemo","__phello__"}:continue
        if file.suffix==".py":add("python/Lib/"+"/".join(parts),file)
    packages={"glcontext","moderngl","numpy","numpy.libs","PIL","imageio_ffmpeg","_moderngl.py"}
    for file,parts in files(deps):
        if not (parts[0] in packages or parts[0].endswith(".dist-info") and parts[0].split("-")[0] in packages|{"pillow"}):continue
        if any(p in {"tests","test","testing","f2py","distutils"} for p in parts[1:]):continue
        if file.name in {"direct_url.json","RECORD"}:continue
        add("python/Lib/site-packages/"+"/".join(parts),file)
with ZipFile(temp) as z:
    if z.testzip():raise ValueError("ZIP 校验失败")
    for path in z.namelist():
        if any(x in path for x in ("/jobs/","/.data/","/.env","/.git/","/workbench.sqlite","/studio.sqlite","/.local-backups/")):
            raise ValueError(path)
    print(len(z.namelist()),"files")
temp.replace(out)
print(out,round(out.stat().st_size/1048576,1),"MiB")
