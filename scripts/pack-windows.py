"""Package the verified local Windows x64 runtime and a clean Next standalone build."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import shutil
import sys
import struct

root = Path(__file__).resolve().parents[1]
build = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root
out = root / "dist" / "拾句Studio-Windows-x64-v0.6.zip"
standalone = build / ".next" / "standalone"
if out.exists() or out.with_suffix(".partial").exists():
    raise FileExistsError("已有同名体验包或未完成的文件，请先保留并移开原文件。")
if not (standalone / "server.js").is_file() or not (build / ".next/static").is_dir():
    raise FileNotFoundError("缺少 standalone 或静态资源，请指定已验证的独立构建目录。")
python = Path(sys.base_prefix)
node = Path(shutil.which("node.exe"))
deps = root / ".data" / "engine-venv" / "Lib" / "site-packages"
if sys.platform != "win32" or sys.version_info[:2] != (3,14) or struct.calcsize("P")!=8:
    raise RuntimeError("使用与已验证环境一致的 Python 3.14 x64 打包。")
engine = root / ".data" / "shiju-engine-v05"
names = ("director.py","themes.py","stage.py","render.py","server.py","self_check.py","requirements.txt","index.html","weekly.json","focus.json")
guide = """拾句 Studio v0.6 · Windows x64 队内试用

启动
完整解压到可写的新目录，例如 D:\\Shiju06。双击“启动拾句.cmd”，保持窗口开启。
浏览器没有自动打开时，复制“工作台已就绪”后的网址。请用新版 Edge 或 Chrome。
不用安装 Git、Node 或 Python。出片需要支持 OpenGL 3.3 的显卡驱动和中文字体。
遇到拦截请先向 Kiao 核对文件来源及报错，勿关闭防护。成片为无声竖屏视频。

若离验收 · 两次出片
1. 第一条用内置模拟素材。进入“视频中心”，点“预览分镜”再点“生成视频”。等到已完成，
   打开“作品库”，记下第一条的标题、短编号及第三幕讲师原话。
2. 第二条用另一批资料。到“社群接入”选择“微信单文件”，导入单个群的已授权、脱敏的明文文件。
   选讲师并复核原问题和回复。缺原问题时不要配给别的问题。点“加入待导入”，检查后勾选确认并点“本机导入”。
   只练习可用“练习样例”目录下的 wechat-export.json，选择发言人 3，勾选“模拟样例”。
   如果收到 B 的两份文件，请用“双文件导入”并选择同一批 messages.json 和 assets.json。
3. 选一条素材，点“选题创作 → 离线试作 → 套用五幕模板”。核对后勾选确认，点“采纳并保存”。
   到“视频中心”生成第二条，等工作台显示已完成。记下第二条短编号。
4. 在启动窗口按回车退出，重新双击“启动拾句.cmd”。打开“作品库”，分别找回两条，
   逐条播放，展开第三幕对照原话，下载视频、封面、发布单。文件名末段含对应的完整任务编号。
   可从作品点“准备发布”编辑文案。核对不会自动发布。
5. 请记录用时、哪一步要人帮忙、两条能否重开和下载。报错发脱敏截图，不附聊天原文或密钥。
   独立复验请用若离和 B 留出的未参与调试的授权资料。随包练习样例只能算模拟试用。

按 Ctrl+K 选择“全部已导入”可查之前保存的原话。“讨论摘要”可以点回出处。
没有直连微信或自动同步。离线流程无需密钥。只有选用 AI 时才填写个人密钥，并确认费用与发送内容。
每台电脑独立保存。重要作品另行下载备份，更新时保留旧目录。请只转发原始 ZIP，勿转发用过的目录。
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

def engine_asset(name):
    path = engine / name
    if name != "render.py":
        return path
    # The teammate preview is video-only. Leave the team's engine source untouched.
    lines = path.read_text(encoding="utf-8").splitlines()
    script = "\n".join(line for line in lines if "music.wav" not in line and "from music import" not in line)
    script = script.replace("'-c:a', 'aac', '-b:a', '192k',", "'-an',")
    if "music(" in script or "'-an'" not in script:
        raise ValueError("渲染器版本变化，请重新核对无声输出。")
    compile(script, name, "exec")
    return script + "\n"

out.parent.mkdir(exist_ok=True)
temp=out.with_suffix(".partial")
with ZipFile(temp,"x",compression=ZIP_DEFLATED,compresslevel=2) as z:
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
    for name in ("wechat-export.json","messages.json","assets.json"):
        add("练习样例/"+name,root/"mocks/import"/name)
    for name in names:add("engine/"+name,engine_asset(name))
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
temp.rename(out)
print(out,round(out.stat().st_size/1048576,1),"MiB")
