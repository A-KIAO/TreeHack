"""Package the verified local Windows x64 runtime and a clean Next standalone build."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import shutil
import sys
import struct

root = Path(__file__).resolve().parents[1]
if len(sys.argv) < 3:
    raise SystemExit("用法：python scripts/pack-windows.py <独立构建目录> <原样 wechat-reader 目录>")
build = Path(sys.argv[1]).resolve()
reader = Path(sys.argv[2]).resolve()
if not (reader / "wx.py").is_file() or not (reader / "LICENSE").is_file():
    raise FileNotFoundError("wechat-reader 目录需要包含 wx.py 和 LICENSE")
out = root / "dist" / "拾句Studio-Windows-x64-v0.7.0.zip"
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
names = ("director.py","themes.py","stage.py","render.py","music.py","server.py","self_check.py","requirements.txt","index.html","weekly.json","focus.json")
guide = """拾句 Studio v0.6.4 · Windows x64 队内试用

一、启动
完整解压到可写的新目录（例如 D 盘的 Shiju06 文件夹），不要直接在 ZIP 里运行。
双击“启动拾句.cmd”，保持窗口开启；浏览器没有自动打开时，复制“工作台已就绪”后的网址，用新版 Edge 或 Chrome。
不用安装 Git、Node 或 Python。出片需要支持 OpenGL 3.3 的显卡驱动和中文字体。
遇到安全软件拦截，请先向 Kiao 核对文件来源及报错，勿关闭防护。成片含程序生成的背景音乐，无人声。

二、先选一条路
A. 只想先看流程：直接使用内置模拟数据，在视频中心、智能选题和脚本页走通；离线试作和视频渲染无需密钥。
B. 要读自己的微信历史（第三方读取器，须本人确认授权和风控）：
   1. 在启动窗口按回车退出工作台，双击根目录的“连接微信.cmd”。
   2. 它会打开随包 wechat-reader 的安装向导。读取器会提示授权与风控风险，可能重启并重新登录微信、
      获取本机数据库密钥并完成首次同步。请本人阅读每一步并确认后再继续；不想装随时关闭即可。
   3. 安装成功后再次双击“启动拾句.cmd”，打开“社群接入 → 微信历史读取”。如仍显示未连接，点“重新检测”。
   4. 填微信里显示的完整群名或 wxid（群名可以直接填，不需要先运行 wx find），以及北京时间的开始和结束日期
      （单次最多 31 天），点“读取微信历史”。
      读到的群名只用于核对，不会自动保存；群代号默认“微信读取群”，可改成自己的匿名代号。
   5. 先选讲师发言人（下拉框显示各发言人的条数）。有明确回复/引用关系时会列出候选卡片；点卡片会带入原问题、回答和标题。核对可修改后点“确认这组问答”；最后在预览底部点一次“确认无误，本机导入”。
      消息号形如 wxr-123；回查原消息时可在读取器用 wx msg 123。
   - 没有直连时：在“微信历史读取 → 没有直连？导入 wx read 的 JSON 输出”选择已保存的完整 JSON。
     可先用“练习样例/wechat-reader.json”，它是合成数据。
   - 工作台自身只调用只读的 wx read ... --json，不取密钥、不重启微信、不调用同步。
     只能读当前登录本人微信的本地记录，结果仅在本机处理；导入前仍需人工复核。
   - 随包 wechat-reader 为第三方组件，见 wechat-reader 目录内 README 与 LICENSE（含作者信息和全文，勿删除）。
     个人免费使用；可把完整安装包私下转给朋友并保留作者信息；不得公开上传、出售，商业或团队经营用途
     及打包进付费服务前须联系作者取得书面授权。

三、做出第一条视频（可先用内置模拟数据）
1. 进入“视频中心”，点“预览分镜”再点“生成视频”；完成后到“作品库”打开，记下标题、短编号和第三幕原话。
2. 换一批资料：回到“社群接入”，用“微信历史读取”或“微信单文件/双文件导入”载入另一段获授权、已脱敏的材料。
   选择讲师并复核原问题和回复；有明确引用关系时可点候选卡片带入，也可用下拉手动选。缺原问题时不要配给别的问题。核对后点“确认这组问答”，最后在预览底部点“确认无误，本机导入”。
   模拟文件在“练习样例”目录：用 wechat-export.json 时选发言人 3，并勾选“模拟样例”；
   双文件用同一批 messages.json 和 assets.json。
3. 打开“智能选题”，选素材后“离线试作 → 套用五幕模板”。核对后勾选确认，点“采纳并保存”，
   再到“视频中心”生成第二条。
4. 在启动窗口按回车退出，再双击“启动拾句.cmd”。到“作品库”找回两条，逐条播放，展开第三幕对照原话，
   下载视频、封面、发布单。可从作品点“准备发布”编辑文案；核对不会自动发布。
5. 复验请记录用时、卡点和两条能否重开下载；报错发脱敏截图，不附聊天原文或密钥。练习样例只算模拟试用。

其他
- 按 Ctrl+K 可搜本机保存的原话、切“全部已导入”；讨论摘要只基于已整理的问答。没有导入的时段或发送者
  查不到，不代表群里没人说过。
- 只有选用 AI 功能才填写个人 API Key，并按页面确认发送内容与费用；密钥不写入草稿或统计。
- 导入本身不会生成脚本、调用模型或发布内容。发布前另行确认素材授权，发布由用户在目标平台手动完成。
- 每台电脑独立保存。重要作品另存备份；更新时保留旧目录。请只转发原始 ZIP，勿转发用过的目录或 data 文件夹。
- 真实模型质量、配音同步和视频公开发布未在本包验证；不要用真实聊天做公开演示或外传。
"""
# v0.7.0：用户说明随文档更新，避免包里仍带旧版首页流程。
guide = (root / "docs" / "使用说明-Windows.txt").read_text(encoding="utf-8-sig")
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
wechat_launcher = """@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0"
if not exist "wechat-reader\\install.ps1" (
 echo 未找到随包的 wechat-reader 安装向导，请重新完整解压。
 pause
 exit /b 1
)
echo 即将打开随包 wechat-reader 的安装向导。
echo 它会说明第三方读取本机微信数据的授权与风控要求；可能重启并重新登录微信。
echo 请本人阅读每一步并确认后再继续。不想连接请直接关闭该窗口。
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "wechat-reader\\install.ps1" -Pause
if errorlevel 1 (
 echo.
 echo 安装没有完成。可把窗口里的脱敏报错发给 Kiao；不要发送密钥或聊天原文。
 pause
)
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
    # v0.6.4 起恢复原引擎自带的程序合成配乐（music.py）；不再改成无声版本。
    return engine / name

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
    add("连接微信.cmd",wechat_launcher.replace("\n","\r\n"))
    add("先读我.txt","\ufeff"+guide.replace("\n","\r\n"))
    add("电脑端快速上手.md",root/"docs/拾句Studio-电脑端快速上手.md")
    add("start.cjs",root/"scripts/start-portable.cjs")
    add("licenses/node-LICENSE.txt",root/"docs/licenses/node-LICENSE.txt")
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
    for name in ("wechat-export.json","messages.json","assets.json","wechat-reader.json"):
        add("练习样例/"+name,root/"mocks/import"/name)
    for file,parts in files(reader):
        add("wechat-reader/"+"/".join(parts),file)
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
    required = (
        "Shiju-Studio/wechat-reader/wx.py",
        "Shiju-Studio/连接微信.cmd",
        "Shiju-Studio/电脑端快速上手.md",
        "Shiju-Studio/app/.next/server/app/api/materials/wechat/route.js",
    )
    missing = [name for name in required if name not in z.namelist()]
    if missing:
        raise ValueError("包内缺少微信历史读取模块: " + ", ".join(missing))
    for path in z.namelist():
        if any(x in path for x in ("/jobs/","/.data/","/.env","/.git/","/workbench.sqlite","/studio.sqlite","/.local-backups/")):
            raise ValueError(path)
    print(len(z.namelist()),"files")
temp.rename(out)
print(out,round(out.stat().st_size/1048576,1),"MiB")
