# Cursed Caravan

A 3D real-time co-op action RPG: three heroes cross a mountain pass in six days, then face the curse.
Play alone with two bot teammates, or with up to three friends in one room. First-person, third-person and high cameras.
Built with AI assistance.

## Version 2
- Landscape, 2D cartoon interface (icons drawn as inline SVG; Fredoka font, SIL OFL).
- Six heroes, each with three attacks (one magic) and a charged mega attack. Items bought with gold between fights.
- C++ physics: knockback momentum, solid obstacles, flying projectiles, delayed spell zones, pickups, 3D debris particles.
- Sand dunes, canyon cliffs, ruins and blowing sand. New spells and heroes' numbers are edited in content/game.py;
  a brand new hero also needs a model and a button entry.

## How it is put together
| Part | Where | What it does |
|---|---|---|
| Simulation | `core/caravan.cpp` (C++20 to WebAssembly) | movement, combat, enemy AI, bot teammates, particles; 30 steps a second, no allocation |
| Content | `content/game.py`, `content/map.py` | heroes, skills, enemies, events; the open world: town, castle, camps, villagers, quests |
| Server | `server/app.py` (FastAPI, WebSocket) | multiplayer rooms running the same core; replays solo runs to verify them |
| Balance | `tools/balance.py` | three bots play many full games with the exact rules |
| Art | `assets/models.py` (Blender) | models built by script, shading baked, exported as glTF |
| 3D view | `web/scene.js` (three.js) | lights, shadows, cameras, animation |
| Controls | `web/game.js` | joystick, buttons, labels, minimap, sound |
| Android | `android/` | WebView shell around the same page |

**Multiplayer is server-authoritative.** Phones send only the stick and button presses. The server steps the
simulation and sends a snapshot 15 times a second. A player who leaves is replaced by a bot; a friend who joins takes a bot's place.

## Run
    pip install -r requirements.txt
    uvicorn server.app:app --host 0.0.0.0 --port 8000
Open `http://localhost:8000`. Friends on the same Wi-Fi open `http://<your computer's IP>:8000`
(in the APK, type that address on the "Play with friends" screen).
Edit `content/game.py`, save, refresh: no C++ recompile needed.

## Change the C++ core
    python build.py                      # needs clang with the wasm32 target

## Change the art
    blender -b -P assets/models.py       # Blender 4
    for f in web/models/*.glb; do npx gltfpack -i $f -o /tmp/p.glb -cc -kn && cp /tmp/p.glb $f; done
    npm install && python build.py       # rebuilds the 3D bundle if web/scene.js changed

## Controls
Drag on the left to move, drag on the right to turn the camera, hold HIT, tap a skill.
Keyboard: W A S D, Space, 1 2 3, Q E to turn, V for the camera.
Fallen friends get up if you stand close to them.

## Check
    python -m pytest -q tests            # needs pytest and httpx
    python tools/balance.py 2000
    sh android/build_apk.sh              # needs a JDK and Android build tools

## Design choices
- Enemies mark the ground before they strike, so getting hit is something you can learn to avoid.
- Every story choice costs something.
- Revive and shared rewards give friends a reason to stay together.
- No timers, daily streaks, random paid rewards or other hooks meant to keep people playing.

## Limits
- Your own movement waits for the server's reply in multiplayer (no client-side prediction), so a slow network is felt.
- Rooms live in the server's memory: a restart ends them. There are no accounts.
- A new skill using an existing effect is Python only. A new kind of effect needs C++.
- The open world is flat: no hills to climb and no house interiors.
- If the frame rate stays low, glow and shadows switch off automatically.

## Version 3
- **Open map**: six monster camps that refill, a boss after 30 kills, nine shared lives, a healing camp with a shop.
- **Gear**: weapon, armor, boots and charm in three rarities, an eight-place bag and potions.
- **Animated characters and scenery** built from Quaternius asset packs (CC0): base characters, outfits, monsters,
  animation libraries, nature, village and props. One skeleton is shared, so clips play on every body.
- Golden-sunset sky, saguaro cacti and a film behind the main menu.

## Version 4

Dune wolf (model rigged by its author, run/attack/die animations made for this game), statues, well, weapon rack, skulls and palms on the maps, painted spell icons, bag sound. See CREDITS.md.

## Version 5: the open world
- About eight times more ground: the town of Marrow Well, Greenwater Oasis, the broken sawmill, Glasscut Mine,
  the Temple of Azhar and a walled castle where the boss waits.
- Eleven villagers, a five-part story with rewards, a talk panel, a quest line with distance, and a full map (tap the round map, or M).
- Inventory screen (BAG, or B): worn gear, sixteen slots, item pictures, sell and equip, town shop.
- Walls and houses block heroes, monsters and shots. Monsters cannot enter the town.
- The layout is data in `content/map.py`; the same file feeds the C++ collision and the 3D view.
- Winning lets the sun set at last.

## Procedural noise (step 1 of the update plan)
`core/noise.h`: Perlin gradient noise, fractal sums (fBm), ridged noise and domain warping, written in C++ and
compiled into the same WebAssembly module as the rules. It drives sand colour, dune shapes, where grass grows,
how tall it is and its colour. A small value noise in the grass shader makes wind gusts.
The same seed always gives the same land, on the phone and on the server.

## Graphics pipeline (12 steps)

Each step from 2 to 12 has a switch in the in-game **FX** panel.

| # | Step | How it works here | Code |
|---|------|-------------------|------|
| 1 | Procedural noise | Perlin noise, fbm, ridged and warped noise make dunes, sand colour and grass | core/noise.h |
| 2 | Normal maps | Slopes of a height map become surface directions, so flat triangles catch light like bumps | core/normalmap.h |
| 3 | Roughness maps | Cracks scatter light, worn tops and a few sand grains shine | core/maps.h |
| 4 | Ambient occlusion | Ground is darkened near walls and rocks (baked once), plus soft shadows under feet | core/maps.h, web/fx.js |
| 5 | HDR sky | C++ paints a sky where the sun is far brighter than white; it lights the whole scene | core/maps.h |
| 6 | Soft shadows | 2048 shadow map with filtered edges | web/fx.js |
| 7 | Planar reflection | The world is drawn a second time, mirrored, into the water, with waves and Fresnel | web/fx.js |
| 8 | Subsurface scattering | A cheap approximation: thin leaves and cloth glow when the sun is behind them | web/fx.js |
| 9 | Particles | Dust, sand, fireflies, embers and fountain, moved by the vertex shader | web/fx.js |
| 10 | Volumetric light | Screen-space light shafts: samples walk towards the sun | web/fx.js |
| 11 | Motion blur | The picture is smeared along the camera's turn and movement | web/fx.js |
| 12 | Colour grade | Cool shadows, warm light, contrast, vignette, grain | web/fx.js |

Slow phones: below 32 frames a second the game first drops steps 6, 7, 10 and 11, and only then shadows, glow and the maps.
Touching the FX panel stops this automatic choice.

## Version 7

- **Bazaar town** built from code (`web/town.js`): sandstone houses, domes, cloth over the street, lanterns, stalls and a gate, merged by material so it stays cheap.
- **Combat**: three-hit combos with a heavy finisher, a dodge roll that avoids all damage, running, monsters that turn on whoever hurts them and call their pack, health that comes back outside fights.
- **Duels** between players (or against a bot): both must agree, nobody dies, the winner takes 40 gold.
- **People with a job**: a trader with a shop, a smith who sharpens weapons, a cook, a priest, a duelling captain. The weapon you wear is the weapon you see.
- **Water you cannot walk through**, one bridge across it, twelve hidden treasure chests.
- **Friends in the middle of a game**: the solo run (seed + commands) is sent to the server, replayed there by the same C++ core, and goes on as an online room. Same seed and commands always give the same state.
- **Stone gates**: six circles to travel between regions; the castle gate opens late in the story.
- **Water and fire shaders**: the fountain's streams, ripples and splashes, flames on every torch.
- **Buttons without frames**, sized by the screen height so they cannot overlap.
- **Oasis speed**: only the nearest pool mirrors the world, at a low resolution, on every second frame, without grass.

## Version 8: a realistic world and a real story

**Story.** Ten tasks (`content/map.py`) of four kinds: fight, find a place, open hidden chests, win a duel. Several end in a choice between two gifts.
The heroes are classes (Knight, Archer, Healer, Mage, Berserker, Rogue), each with a past of its own. Players type their own name; the server cleans it and shares it with the room.

**World made by rules, not by hand**
- `core/grow.h` (C++): space colonization. Branches compete for points in the air, which gives trees and climbing vines.
- `content/grammar.py` (Python) + `web/town.js`: shape grammar. House → storeys → walls → a row of tiles (door, window, balcony, lattice).
- `web/cactus.js`, `web/palm.js`, `web/falls.js`: ribbed cacti, date palms, and a waterfall in layers (sheet → ropes → drops → plumes).

**Materials.** `assets/textures.py` makes every surface from noise: colour, normal, and a map that packs ambient occlusion and roughness.
Sand, dune, cobble, plaster, cut stone, glazed tile, rock, bark, wood. Cliffs use triplanar mapping, moss on top and wet rock beside the water.

**Light and water.** PCSS soft shadows, ambient occlusion (GTAO, written for this game), image based light, tone mapping, light shafts, bloom, soft particles.
The pond refracts what is under it, mirrors what is above it, and has flow maps and caustics. Phones start with the lighter set; Settings turns the rest on.
