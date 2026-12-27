"""Starts the game on Render, even when an upload lost its folders.

Render runs `uvicorn server.app:app`. The real code lies in game.zip with all its folders; this file unpacks it once
and tells Python that the package `server` lives there.
"""
import tempfile
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = Path(tempfile.mkdtemp(prefix="caravan-"))
with zipfile.ZipFile(HERE / "game.zip") as pack:
    pack.extractall(ROOT)
(ROOT / "cursed-caravan.apk").symlink_to(HERE / "cursed-caravan.apk")

__path__ = [str(ROOT / "server")]                 # `import server.app` now finds server/app.py inside the pack
