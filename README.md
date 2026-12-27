# Cursed Caravan

An online action RPG in one shared world. Eleven days ago the sun stopped. Up to twelve players share the same desert,
take tasks together, grow in level and finally face the Curse Bearer. Runs on Android, iPhone and in the browser, and offline with two companions.

| Part | Language | Where |
| --- | --- | --- |
| Simulation: movement, fighting, monsters, tasks, levels | C++20 → WebAssembly | `core/` |
| Server: shared world, saves, ranking | Python, FastAPI, wasmtime | `server/` |
| Content: classes, items, monsters, map, story, house grammar | Python | `content/` |
| Tools: content checks, balance simulation, textures | Python, numpy | `tools/`, `assets/` |
| Picture, sound, interface | JavaScript, three.js, GLSL | `web/` |

## One core, two homes

The same `caravan.wasm` runs on the server (online, the single source of truth) and inside the page (offline).
It is deterministic and never allocates memory: the same commands always give the same world, and a test proves it.

```
phone ── "input 100 0 1" ──▶  server/world.py ──▶ core (C++) 30 steps a second
phone ◀── only what changed ── server/wire.py ◀── snapshot   15 times a second
```

* **No cheating**: a phone can only say what it presses. `server/commands.py` is the whole list of what a player may ask.
* **Little traffic**: a snapshot is 1816 numbers; only the differences travel.
* **Saves without a database**: the server signs your hero (HMAC-SHA256) and your phone keeps it.
* **Python stays small**: one step takes about 0.03 ms, because the heavy work is C++.

### The core, file by file

`support` → `state` → `physics` (solids in a grid, water, bridge), `progress` (levels, gear, loot), `party` (companies, duels) → `quests` → `combat`
(damage, projectiles, spells) → `bots` → `heroes` → `monsters` → `caravan.cpp`, the front door. Each file only knows the ones before it.

### The page, file by file

`game.js` puts everything together. `net` line to the server · `decode` snapshot to objects · `controls` · `hud` · `panels` · `story` · `sound` ·
`effects` recipes for spells · `magic` their ingredients · `scene` the 3D world, with `town` (shape grammar), `plants` (space colonization), `palm`, `cactus`, `falls`, `water`, `bridge`, `fx` (light and lens).

## Run it

```
pip install -r requirements.txt pytest httpx
npm install                         # three.js and esbuild
python build.py                     # C++ → wasm, scripts → one file, pictures → one pack
uvicorn server.app:app              # http://127.0.0.1:8000
python -m pytest -q tests           # rules, server, content, visuals
python tools/check_content.py       # finds mistakes in map and story
python tools/balance.py 3 20        # computer heroes play 20 minutes per class
bash android/build_apk.sh           # Android app
```

`tests/browser/two_players.py` opens two real browsers on a real server: they share a task, fight, and one of them comes back after a reload.

## Change the game without touching C++

A new spell, item, monster, camp or task is a few lines in `content/`. Example: `skill("Fireball", "bolt", 26, 5, range=12, radius=2.8)`.

## How it was made

Designed and directed by the project owner, written with AI assistance. Some models and pictures are downloads; see `CREDITS.md`.
