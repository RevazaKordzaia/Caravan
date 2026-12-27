"""Compile C++ only when it changed, then pack the Python content into the page."""
import base64
import json
import pathlib
import shutil
import subprocess
import sys

root = pathlib.Path(__file__).parent
sys.path.insert(0, str(root / "tools"))
from content import load  # noqa: E402


def page(content):
    wasm = base64.b64encode((root / "dist" / "caravan.wasm").read_bytes()).decode()
    html = (root / "web" / "index.html").read_text()
    html = html.replace("<!--FONT-->", base64.b64encode((root / "web" / "vendor" / "font.woff2").read_bytes()).decode())
    script = (root / "web" / "game.js").read_text()
    scene = (root / "web" / "vendor" / "scene.js").read_text().replace("</script", "<\\/script")
    models = json.dumps({p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted((root / "web" / "models").glob("*.glb"))})
    textures = json.dumps({p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted((root / "web" / "tex").glob("*.jpg"))})
    video = base64.b64encode((root / "web" / "video" / "intro.mp4").read_bytes()).decode()
    images = json.dumps({p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted((root / "web" / "icons").glob("*.webp"))})
    sounds = json.dumps({p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted((root / "web" / "sound").glob("*.mp3"))})
    data = json.dumps(content).replace("</", "<\\/")
    return html.replace("<!--SCRIPTS-->", f'<script>const WASM="{wasm}",CONTENT={data},MODELS={models},TEXTURES={textures},VIDEO="{video}",IMAGES={images},SOUNDS={sounds};</script>\n<script>\n{scene}\n</script>\n<script>\n{script}\n</script>')


def build():
    (root / "dist").mkdir(exist_ok=True)
    source, out = root / "core" / "caravan.cpp", root / "dist" / "caravan.wasm"
    if not out.exists() or out.stat().st_mtime < max(f.stat().st_mtime for f in (root / "core").iterdir()):
        if not shutil.which("clang++"):
            sys.exit("clang++ is needed to rebuild the C++ core")
        subprocess.run(["clang++", "--target=wasm32", "-std=c++20", "-O3", "-nostdlib", "-fno-builtin", "-fno-exceptions", "-fno-math-errno",
                        "-Wl,--no-entry", "-o", str(out), str(source)], check=True)
        print("compiled C++")
    bundle = root / "web" / "vendor" / "scene.js"
    scene = root / "web" / "scene.js"
    if not bundle.exists() or bundle.stat().st_mtime < max(f.stat().st_mtime for f in (scene, root / "web" / "fx.js", root / "web" / "town.js", root / "web" / "magic.js", root / "web" / "falls.js", root / "web" / "palm.js", root / "web" / "water.js", root / "web" / "plants.js", root / "web" / "cactus.js") if f.exists()):
        bundle.parent.mkdir(exist_ok=True)
        subprocess.run(["npx", "esbuild", str(scene), "--bundle", "--minify", "--format=iife", "--global-name=Scene",
                        "--footer:js=const createWorld=Scene.createWorld;", f"--outfile={bundle}"], check=True, cwd=root)
    (root / "dist" / "index.html").write_text(page(load()))
    print("built dist/index.html")


if __name__ == "__main__":
    build()
