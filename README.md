# Cursed Caravan

An online action RPG in one shared world. Eleven days ago the sun stopped. Up to twelve players share the same desert,
take tasks together, fight each other outside the town, grow in level and finally face the Curse Bearer. Three towns with leaders who think for
themselves: the thieves of Marrow Well, golden Sunhold, and Tezcal with its step pyramid. Runs on Android, iPhone and in the browser, and offline with two companions of your choice.

| Part | Language | Where |
| --- | --- | --- |
| Simulation: movement, fighting, monsters, tasks, levels | C++20 → WebAssembly | `core/` |
| Server: shared world, saves, ranking | Python, FastAPI, wasmtime | `server/` |
| Content: classes, items, monsters, map, story, house grammar | Python | `content/` |
| Tools: content checks, balance simulation, textures | Python, numpy | `tools/`, `assets/` |
| Picture, sound, interface | JavaScript, three.js, GLSL | `web/` |
| Android app | Kotlin | `android/` |
| iPhone app (written, not built yet: needs a Mac) | Swift, SwiftUI | `ios/` |

## One core, two homes

The same `caravan.wasm` runs on the server (online, the single source of truth) and inside the page (offline).
It is deterministic and never allocates memory: the same commands always give the same world, and a test proves it.

```
phone ── "input 100 0 1" ──▶  server/world.py ──▶ core (C++) 30 steps a second
phone ◀── only what changed ── server/wire.py ◀── snapshot   15 times a second
```

* **No cheating**: a phone can only say what it presses. `server/commands.py` is the whole list of what a player may ask.
* **Little traffic**: a snapshot is about 3500 numbers. Every player gets only what is near (interest management), and of that only what changed. Both are done in C++.
* **No waiting**: your own hero is walked on the phone by the same C++ (client prediction) and corrected softly by the server.
* **Saves without a database**: the server signs your hero (HMAC-SHA256) and your phone keeps it.
* **Python stays small**: one step takes about 0.05 ms, because the heavy work is C++.

### The core, file by file

`support`, `ecs` (arrows and loot are entities with components) → `state` → `physics` (solids in a grid, water, bridge) → `path` (A* round houses and walls), `progress` (levels, gear, loot), `party` (companies, duels) → `quests` → `combat`
(damage, projectiles, spells) → `behaviour` (behaviour trees built at compile time: companions and the king) → `bots` → `heroes` → `monsters` (a state machine) → `people` (the townsfolk) → `caravan.cpp`, the front door. Each file only knows the ones before it.

### The page, file by file

`game.js` puts everything together. `net` line to the server · `decode` snapshot to objects · `controls` · `hud` · `panels` · `story` · `sound` ·
`effects` recipes for spells · `magic` their ingredients · `scene` the 3D world, with `town` (shape grammar), `plants` (space colonization), `palm`, `cactus`, `falls`, `water`, `bridge`, `fx` (light and lens).

## World events are Python scripts

A raid on the town, a champion hunt, a lost caravan and the blood moon live in `server/events/stories.py`. An event is a generator: it acts, yields
how long it waits, and goes on where it stopped. The `Stage` hides the C++ core behind names from the content, and the `Director` picks what happens next.

```python
wave = [stage.summon("Dune wolf", stage.around(GATE, 5), goal=FOUNTAIN, raid=True) for _ in range(stage.crowd(4, 1))]
won = yield Until(lambda: not stage.alive(wave), limit=100)
```

Every event is tested to end by itself, to clean up, and a mistake in one script never stops the world. In town, Brother Odo rings the bell for a raid at any time.

## Leaders who think

`server/events/leaders.py` and `thieves.py` are utility AI: every few seconds Varos, Itzel and Mother Nino look at their town, give points to each plan
(hold the gate, surround the intruder, recruit, send a war party, set a bounty, hold a feast) and follow the best one. `law.py` sends police after
players who attack others, `curse.py` keeps one curse for the whole world, and `analytics.py` counts where players fall (`/api/stats`).

`server/events/diplomacy.py`: an envoy can be won with honour, gold or fear. Each one likes another argument, looks at who is asking and remembers how
the last campaign ended. After a yes an army gathers, follows the friend who called and storms Sunhold.

## Sixty pictures a second

The page measures itself and climbs a ladder of six qualities (`LADDER` in `web/scene.js`), from "fastest" to "cinema"; the choice is remembered per device.
The town is merged into a few materials with vertex colours, things that never move are not recalculated, bodies of monsters are reused from a pool, far
people move with fewer pictures, and all shaders and textures are prepared behind the loading picture.

`web/upscale.js` draws the world with fewer pixels and enlarges it with a bicubic filter and contrast-adaptive sharpening, like FSR on a console. The number of
pixels follows a stopwatch inside the graphics chip, twice a second, so quality only drops when fewer pixels are not enough. Near things are drawn first,
big surfaces are cut into squares, and far plants and people have simpler shapes.

## Next version

Goal-planning monsters (GOAP), trade with prices by region, mounts, heat shimmer, lag compensation, a database for saves.

## Run it

```
pip install -r requirements.txt pytest httpx
npm install                         # three.js and esbuild
python build.py                     # C++ → wasm, scripts → one file, pictures → one pack
uvicorn server.app:app              # http://127.0.0.1:8000
python -m pytest -q tests           # rules, server, content, visuals
python tools/check_content.py       # finds mistakes in map and story
python tools/balance.py 3 20        # computer heroes play 20 minutes per class
python tools/robots.py 12 30        # twelve robot players join the running server and measure it
bash android/build_apk.sh           # Android app (needs the Kotlin compiler, see the script)
```

`tests/browser/two_players.py` opens two real browsers on a real server: they share a task, fight, and one of them comes back after a reload.

## Change the game without touching C++

A new spell, item, monster, camp or task is a few lines in `content/`. Example: `skill("Fireball", "bolt", 26, 5, range=12, radius=2.8)`.

## How it was made

Designed and directed by the project owner, written with AI assistance. Some models and pictures are downloads; see `CREDITS.md`.
