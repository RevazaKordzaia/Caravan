// Controls and interface. Every rule lives in the C++ core; every number comes from Python.
// Solo: the core runs here. With friends: it runs on the server and this file sends button presses.
(async () => {
const $ = (id) => document.getElementById(id), canvas = $("c"), ctx = canvas.getContext("2d"), ui = $("ui"), pad = $("pad");
const core = (await WebAssembly.instantiate(Uint8Array.from(atob(WASM), (c) => c.charCodeAt(0)))).instance.exports;
for (const [name, ...args] of CONTENT.calls) core[name](...args);
const world = await createWorld($("world"), MODELS, TEXTURES, CONTENT.map, core);
const { heroes, skills, enemies, events, items } = CONTENT;
const MODEL_NAMES = enemies.map((e) => e.model);
world.rarity = items.map((it) => it.rarity);
const RARITY = ["#e8e8e8", "#4aa8ff", "#c860ff"], SLOTS = ["Weapon", "Armor", "Boots", "Charm"];
const BOONS = [["Sharpened blades", "+2 power"], ["Hearty stew", "+12 max health"], ["Iron plating", "+30 wagon"],
  ["Full sacks", "+3 food"], ["Night of rest", "Heal half"]];
const NODES = [["Fight", "Bandits and beasts. Win a reward."], ["Elite fight", "Much harder. Win a reward."],
  ["Unknown", "A story, and a choice"], ["Camp", "Heal a third, repair a little"], ["The Curse Bearer", "End the curse"]];
const VIEWS = ["third", "first", "top"], VIEW_NAMES = { third: "3rd person", first: "1st person", top: "High view" };
try { const v = localStorage.getItem("view"); if (VIEWS.includes(v)) world.view = v; } catch {}

let s = null, net = null, W = 400, H = 400, time = 0, floats = [], seed = 1, gen = 0, shownKey = "", screen = "title";
let favourite = 0;
let steps = 0, log = [], lag = 0, verdict = "", storm = false, audio, muted = false, physicsMs = 0, alive = 0, lastLook = 0;

// ---------- cartoon icons, drawn here so the game needs no image files ----------
const svg = (body, fill = "#fff") => `<svg viewBox="0 0 32 32" fill="${fill}" stroke="#2a1220" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const ICONS = {
  hit: svg('<path d="M24 3h5v5L15 22l-5-5z"/><path d="M7 16l9 9-3 2-3-3-4 5-3-3 5-4-3-3z" fill="#ffc531"/>'),
  strike: svg('<path d="M4 24C6 10 18 3 29 5c-9 3-14 8-16 14l5 1-9 9-6-9z"/>'),
  shot: svg('<path d="M3 29l4-9 3 3L22 11l-4-3 11-5-5 11-3-4L9 22l3 3z"/>'),
  volley: svg('<path d="M9 3v15H5l6 9 6-9h-4V3zM22 6v14h-3l5 9 5-9h-3V6z" fill="#ffe27a"/>'),
  bolt: svg('<path d="M20 4c8 4 11 13 6 20s-16 6-19-1c5 3 10 1 10-3-7 0-9-6-6-10 0 3 2 4 4 3-2-4 0-8 5-9z" fill="#ffb02e"/><circle cx="17" cy="21" r="4" fill="#fff3a0"/>'),
  burn: svg('<path d="M16 2c2 7 10 9 9 18-1 6-5 10-10 10S5 26 6 19c1-4 3-5 4-8 1 3 2 4 4 4-2-5 0-9 2-13z" fill="#ff8a2a"/><path d="M16 17c4 4 4 10 0 11-4-1-4-7 0-11z" fill="#ffe27a"/>'),
  nova: svg('<path d="M16 2l3 9 9-4-5 8 7 5-10 1 1 9-6-7-6 7 1-9-8-2 8-5-5-8 8 5z"/>'),
  heal: svg('<path d="M11 3h10v8h8v10h-8v8H11v-8H3V11h8z" fill="#8dff7a"/>'),
  heal_all: svg('<path d="M16 29C4 21 2 14 4 9c3-7 10-6 12-1 2-5 9-6 12 1 2 5 0 12-12 20z" fill="#ff8ab0"/><path d="M13 12h6v4h4v6h-4v4h-6v-4H9v-6h4z"/>'),
  shield_all: svg('<path d="M16 2l12 5v9c0 8-7 12-12 14C11 28 4 24 4 16V7z"/><path d="M16 8l6 3v6c0 4-3 6-6 8z" fill="#ffc531"/>'),
  dash: svg('<path d="M14 6l12 10-12 10v-6H8v-8h6z"/><path d="M2 9h8M1 16h4M2 23h8" fill="none"/>'),
  taunt: svg('<path d="M4 12h6l12-8v24l-12-8H4z" fill="#ffc531"/><path d="M26 10c3 3 3 9 0 12" fill="none"/>'),
  meteor: svg('<path d="M3 3l13 5-3 3 9 2-5 2 6 4-9 8-7-6 2-4-5-3 3-2z" fill="#ff8a2a"/><circle cx="20" cy="22" r="8" fill="#9a6a5a"/><circle cx="18" cy="20" r="2" fill="#c9998a"/>'),
  rage: svg('<path d="M4 4l8 5 4-6 4 6 8-5-3 11c0 9-5 14-9 14S7 24 7 15z" fill="#ff5a43"/><path d="M11 16l4 2M21 16l-4 2M12 23h8" fill="none"/>'),
  run: svg('<circle cx="20" cy="5" r="3.4"/><path d="M8 13l7-4 5 3 3 5h5M15 11l-3 8 6 4-2 8M12 19l-3 5H3" fill="none" stroke-width="4.4"/><path d="M8 13l7-4 5 3 3 5h5M15 11l-3 8 6 4-2 8M12 19l-3 5H3" fill="none" stroke="#fff" stroke-width="2"/>'),
  roll: svg('<path d="M16 4a12 12 0 1 0 12 12h-5a7 7 0 1 1-7-7v5l9-7-9-7z"/>'),
  day: svg('<circle cx="16" cy="16" r="7" fill="#ffc531"/><path d="M16 2v4M16 26v4M2 16h4M26 16h4M6 6l3 3M23 23l3 3M26 6l-3 3M9 23l-3 3" fill="none"/>'),
  food: svg('<path d="M7 12c0-5 4-7 9-7s9 2 9 7v15H7z" fill="#ffb45a"/><path d="M12 13v6M17 12v7M22 13v6" fill="none"/>'),
  wagon: svg('<path d="M4 18c0-10 5-14 12-14s12 4 12 14z" fill="#fff0cf"/><path d="M3 18h26v5H3z" fill="#c97b3a"/><circle cx="9" cy="26" r="4" fill="#8a5530"/><circle cx="23" cy="26" r="4" fill="#8a5530"/>'),
  level: svg('<path d="M16 2l4 9 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1z" fill="#ffc531"/>'),
  gold: svg('<circle cx="16" cy="16" r="13" fill="#ffc531"/><circle cx="16" cy="16" r="7" fill="#ffe27a"/>'),
};
const COLORS = { strike: "#ff8a3d", shot: "#35b6ff", volley: "#35b6ff", bolt: "#b06bff", burn: "#ff6a2a", nova: "#4f8bff", heal: "#4cc35a", heal_all: "#e0569a", shield_all: "#35a7e8", dash: "#20c5b5", taunt: "#e8912a", meteor: "#d8432f", rage: "#c9303a" };

// painted and rendered icons: the picture itself is the button
const art = (name, cls = "") => `<img alt="" draggable="false" class="${cls}" src="data:image/webp;base64,${IMAGES[name]}">`;
const icon = (sk) => art("sk_" + sk.name.toLowerCase().replaceAll(" ", "_"));
// the attack button shows the weapon you hold
function weaponArt(me) {
  const hero = MODEL_HEROES[me.type], it = items[me.gear[0]];
  if (hero === "nino") return art(it?.rarity > 1 ? "hit_crossbow" : "hit_nino");
  if (hero === "tekla" || hero === "luka") return art(it ? (it.model === "GreatSceptre" || it.rarity > 1 ? "hit_luka" : "hit_tekla") : "hit_" + hero);
  if (!it) return art("hit_" + hero);
  return it.model ? art("item" + me.gear[0], "square") : art(it.name === "Rune staff" ? "hit_rune" : it.name === "Sun hammer" ? "hit_hammer" : "hit_blade");
}
const MODEL_HEROES = heroes.map((h) => h.model);

// ---------- reading the core ----------
function decode(a) {
  const c = (v) => v / 100, rows = (start, n, size) => Array.from({ length: n }, (_, i) => a.slice(start + i * size, start + (i + 1) * size));
  return {
    state: a[0], day: a[1], food: a[2], wagon: a[3], power: a[4], nodes: [a[5], a[6]], event: a[7], boons: [a[8], a[9], a[10]], kills: a[11], tick: a[12],
    goalX: c(a[13]), goalZ: c(a[14]), wagonX: c(a[15]), wagonZ: c(a[16]), level: a[17], open: a[19], lives: a[20], boss: a[21], quest: a[22] >> 1, questOn: a[22] & 1, questCount: a[23],
    heroes: rows(24, 3, 44).map((r) => ({ x: c(r[0]), z: c(r[1]), fx: c(r[2]), fz: c(r[3]), hp: r[4], max: r[5], shield: r[6], cd: [r[7], r[8], r[9], r[10]], swing: r[11], moving: r[12], human: r[13], revive: r[14], type: r[15], ult: r[16], rage: r[17], haste: r[18], gold: r[19], gear: r.slice(20, 24), bag: r.slice(24, 40), potions: r[40], camp: r[41], down: r[42], keen: r[43] & 15, combo: r[43] >> 4 & 3, duel: (r[43] >> 8 & 15) - 1, safe: r[43] >> 12 & 1, run: r[43] >> 13 & 1 })),
    foes: rows(156, 26, 16).map((r) => ({ on: r[0], type: r[1], x: c(r[2]), z: c(r[3]), fx: c(r[4]), fz: c(r[5]), hp: r[6], max: r[7], stun: r[8], burn: r[9], windup: r[10], total: r[11], ax: c(r[12]), az: c(r[13]), radius: c(r[14]), id: r[15] })),
    obstacles: rows(572, 24, 4).map((r) => ({ x: c(r[0]), z: c(r[1]), r: c(r[2]), kind: r[3] })),
    drops: rows(668, 16, 4).map((r) => ({ on: r[0], x: c(r[1]), z: c(r[2]), kind: r[3] })),
    shots: rows(732, 32, 6).map((r) => ({ on: r[0], x: c(r[1]), z: c(r[2]), vx: c(r[3]), vz: c(r[4]), kind: r[5] })),
    zones: rows(924, 8, 5).map((r) => ({ on: r[0], x: c(r[1]), z: c(r[2]), r: c(r[3]), kind: r[4] })),
    chests: a[964],
  };
}
const localSnapshot = () => decode(Array.from(new Int32Array(core.memory.buffer, core.snapshot(), 965)));
const chunks = (a) => Array.from({ length: a.length / 4 }, (_, i) => a.slice(i * 4, i * 4 + 4));
function localEffects() {
  const n = core.fx_count();
  if (n) playEffects(chunks(Array.from(new Int32Array(core.memory.buffer, core.effects(), n * 4))));
  core.fx_clear();
}

// ---------- sound: real recordings and synthesised effects, music that follows the fight ----------
const tuning = { music: true, buzz: true };
try { Object.assign(tuning, JSON.parse(localStorage.getItem("sound") || "{}")); muted = !!tuning.muted; } catch {}
const keepTuning = () => { try { localStorage.setItem("sound", JSON.stringify({ ...tuning, muted })); } catch {} };
const clips = {}, loops = {};
let musicOut, soundOut, lastPlayed = {};
function startAudio() {
  const A = window.AudioContext || window.webkitAudioContext;
  if (audio || !A) { if (audio?.state === "suspended") audio.resume(); return; }
  audio = new A();
  const press = audio.createDynamicsCompressor(); press.connect(audio.destination);       // keeps many blows at once from crackling
  musicOut = audio.createGain(); soundOut = audio.createGain(); musicOut.connect(press); soundOut.connect(press);
  for (const [name, data] of Object.entries(SOUNDS)) {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    audio.decodeAudioData(bytes.buffer, (b) => { clips[name] = b; if (["theme", "battle", "ambient", "river"].includes(name)) startLoop(name, b); }, () => {});
  }
}
function startLoop(name, buffer) {
  const q = audio.createBufferSource(), g = audio.createGain();
  q.buffer = buffer; q.loop = true; q.loopStart = 0.03; q.loopEnd = buffer.duration - 0.03; g.gain.value = 0;
  q.connect(g).connect(name === "theme" || name === "battle" ? musicOut : soundOut); q.start(); loops[name] = g;
}
// play a clip; the same clip never starts twice within 45 ms, and its pitch varies a little
function play(name, volume = 1, speed = 1, vary = 0.06) {
  if (muted || !audio || !clips[name] || audio.currentTime - (lastPlayed[name] || -1) < 0.045) return;
  lastPlayed[name] = audio.currentTime;
  const q = audio.createBufferSource(), g = audio.createGain();
  q.buffer = clips[name]; q.playbackRate.value = speed * (1 + (Math.random() - 0.5) * 2 * vary); g.gain.value = volume; q.connect(g).connect(soundOut); q.start();
}
let danger = 0, stepAt = 0;
function mixer(dt) {
  if (!audio || !musicOut) return;
  const me = s && s.heroes[world.me], live = screen === "game" && me && world.action;
  const fight = live && (me.duel >= 0 || (s.open ? s.foes.some((f) => f.on && f.hp > 0 && Math.hypot(f.x - me.x, f.z - me.z) < 13) : s.state === 2));
  danger = Math.max(0, Math.min(1, danger + (fight ? dt * 1.6 : -dt * 0.3)));                 // in quickly, out slowly
  const to = (name, v) => loops[name]?.gain.setTargetAtTime(v, audio.currentTime, 0.12);
  musicOut.gain.value = tuning.music && !document.hidden ? 1 : 0; soundOut.gain.value = muted || document.hidden ? 0 : 1;
  to("theme", 0.42 * (1 - danger) * (live && s.open && !me.camp ? 0.8 : 1)); to("battle", 0.5 * danger);
  to("ambient", live && s.open ? 5 : 0);
  const pools = CONTENT.map.pools, water = live && s.open ? Math.min(Math.hypot(me.x, me.z + 3) - 1, ...pools.map(([x, z, r]) => Math.hypot(me.x - x, me.z - z) - r)) : 99;
  to("river", Math.max(0, 0.5 * (1 - water / 14)));
  if (live && me.hp > 0 && me.moving && time > stepAt) {
    const b = CONTENT.map.bridge, wood = Math.abs(me.z - b.z) < b.half && me.x > b.x0 - 3 && me.x < b.x1 + 3;
    stepAt = time + (me.run ? 0.25 : 0.34); play(wood ? "thud" : "step", wood ? 0.18 : 0.35, wood ? 1.9 : 1, 0.12);
  }
}
const buzz = (pattern) => { if (tuning.buzz) try { navigator.vibrate?.(pattern); } catch {} };

// ---------- effects ----------
const burst = (at, height, n, speed, up, kind) => core.emit(at.x, height, at.z, n, speed, up, kind);   // real debris: it falls and bounces
function screenAt(p, height) { const q = world.project(p.clone().setY(height)); return [q.x, q.y, q.seen]; }
function say(a, text, color, big) {
  const [x, y, seen] = screenAt(a.home, 1.7 * a.size);
  if (seen) floats.push({ x: x + (Math.random() - 0.5) * 36, y, text, color, life: 1, big });
}
const DROPS = ["healed", "RAGE!", "swift!", "charged!", "treasure!"];
const loud = (a) => { const me = world.heroes[world.me].home; return Math.max(0, 1 - Math.hypot(a.home.x - me.x, a.home.z - me.z) / 26); };
// how each kind of spell looks and sounds
function showSpell(a, sk, mega) {
  const m = world.magic, { x, z } = a.home, c = heroes[a.kind].color, r = Math.max(2, sk.radius / 1), v = loud(a);
  m.circle(x, z, mega ? 3.4 : 1.7, c, mega ? 1.5 : 0.8);
  world.flash(a.home, c);
  if (mega) { m.pillar(x, z, 2, c, 1.1); m.star(x, 1.4, z, 7, c, 0.35); play("magic", 0.9 * v, 0.75); }
  if (sk.effect === "nova") {
    m.wave(x, z, r, c, 0.55); m.wave(x, z, r * 0.7, 0xffffff, 0.4);
    if (sk.name === "Frost ring") { m.shards(x, z, r * 0.85, "ice", 20); play("ice", 0.9 * v); }
    else if (sk.name === "Earthquake") { m.shards(x, z, r * 0.8, "rock", 22); play("heavy", v, 0.7); play("fire", 0.6 * v, 0.7); }
    else if (sk.name === "Holy wave") { m.pillar(x, z, 1.4, 0xffe080, 0.7); play("magic", 0.8 * v, 1.1); }
    else { m.star(x, 1.2, z, 5, 0xfff0b0, 0.3); play("magic", 0.7 * v, 1.35); }
  } else if (sk.effect === "strike") { world.slash(Object.assign(a, { combo: 3 }), c); play("swing1", 0.8 * v, 0.8); play("heavy", 0.7 * v); }
  else if (sk.effect === "meteor") { m.star(x, 1.8, z, 3, 0xff8a30, 0.3); play("fire", 0.6 * v, 1.3); }
  else if (sk.effect === "rage") { m.pillar(x, z, 1.2, 0xff3020, 1); m.wave(x, z, 3, 0xff4030); play("growl", 0.9 * v, 1.2); }
  else if (sk.effect === "taunt") { m.wave(x, z, 6, 0xffb040, 0.7); play("growl", v, 0.95); }
  else if (sk.effect === "dash") { m.wave(x, z, 1.8, c, 0.3); m.star(x, 0.9, z, 2.6, c, 0.22); play("swing2", 0.8 * v, 0.7); }
  else if (sk.effect === "bolt" || sk.effect === "burn") { m.star(x + Math.cos(a.face) * 0.8, 1.3, z - Math.sin(a.face) * 0.8, 2.6, sk.effect === "bolt" ? 0x9fb8ff : 0xff8a30, 0.25); play(sk.effect === "bolt" ? "magic" : "fire", 0.6 * v, 1.3); }
  else if (sk.effect === "shot" || sk.effect === "volley") { m.star(x, 1.3, z, 2.4, c, 0.2); play("swing1", 0.8 * v, 1.2); }
  else play("magic", 0.7 * v);
}
function playEffects(list) {
  if (!s) return;
  const m = world.magic;
  for (const [type, side, index, value] of list) {
    if (type === 10) {                                       // something slams the ground
      const at = side === 1 ? s.foes[index] : side === 2 ? s.zones[index] : world.heroes[index]?.home;
      if (at) {
        const where = side === 1 ? { x: at.ax, z: at.az } : at, r = value / 100, me = world.heroes[world.me].home, near = Math.max(0, 1 - Math.hypot(where.x - me.x, where.z - me.z) / 24);
        m.wave(where.x, where.z, r, side === 1 ? 0xff5030 : 0xffd070, 0.4); burst(where, 0.1, Math.min(140, value / 3), value / 120, 5, 2);
        if (value > 200) { m.shards(where.x, where.z, r * 0.7, "rock", 10); play("heavy", near); world.shake = Math.max(world.shake, 0.3 * near); if (near > 0.6) buzz(35); }
        else { play("thud", 0.5 * near); world.shake = Math.max(world.shake, 0.05 * near); }
      }
      continue;
    }
    if (type === 14) {                                       // a fireball bursts
      const q = s.shots[index];
      if (q) { world.blast(q.x, q.z, 2.6, value === 2 ? 0xff7a1e : 0x8fb4ff); burst(q, 0.8, 140, 6, 7, 0); }
      world.shake = Math.max(world.shake, 0.2); play("fire", 0.8);
      continue;
    }
    const a = side ? world.foes[index] : world.heroes[index];
    if (!a) continue;
    const up = 1.1 * a.size, mine = !side && index === world.me, v = loud(a), { x, z } = a.home;
    if (type === 1) {
      const me = world.heroes[world.me], big = side && value > 25;
      a.hit = 0.18; say(a, "-" + value, mine ? "#ff5a4a" : big ? "#ffd23a" : side ? "#ffe0a0" : "#ff9a8a", big); burst(a.home, up, big ? 26 : 12, 3.4, 4, 0);
      m.star(x + (Math.random() - 0.5) * 0.4, up + Math.random() * 0.4, z + (Math.random() - 0.5) * 0.4, big ? 2.7 : 1.7, side ? 0xffd890 : 0xff7a60);
      if (mine) { world.shake = 0.2; play("hurt", 0.8); buzz(value > 40 ? [60, 30, 60] : 45); }
      else if (side) { play(big ? "heavy" : Math.random() < 0.35 ? "clang" : "thud", (big ? 0.8 : 0.6) * v); if (me.act > 0 && v > 0.6) buzz(big ? 28 : 12); }
    }
    if (type === 2) { say(a, "+" + value, "#9dff9a"); m.pillar(x, z, 0.9, 0x70ff80, 0.8); burst(a.home, 0.4, 24, 0.8, 2, 1); play("heal", 0.5 * v); }
    if (type === 3) { m.pillar(x, z, 1.1, 0x60b8ff, 0.7); m.wave(x, z, 1.4, 0x8fd3ff); play("clang", 0.4 * v, 0.7); }
    if (type === 4) { burst(a.home, up, 120, 4.5, 6, side ? 3 : 2); m.star(x, up, z, 3.5, side ? 0xffb060 : 0xff5040, 0.3); play("die", 0.7 * v, side ? 1 : 0.8); if (mine) buzz([120, 60, 120]); }
    if (type === 5) { floats.push({ x: W / 2, y: H * 0.3, text: "wagon -" + value, color: "#ffb04a", life: 1.2 }); play("heavy", 0.6); }
    if (type === 6) { burst(a.home, up, 12, 1, 3, 0); m.star(x, up, z, 1.6, 0xff7a20, 0.25); }
    if (type === 7) say(a, "stunned", "#fff3a0");
    if (type === 8) { a.combo = value; play("swing2", (mine ? 0.7 : 0.3) * v, value === 3 ? 0.8 : 1.15); }
    if (type === 9) { a.combo = value; world.slash(a, heroes[a.kind].color); play(value === 3 ? "swing1" : "swing2", (mine ? 0.8 : 0.35) * v, value === 3 ? 0.8 : 1); }
    if (type === 11) { say(a, "back up!", "#9dff9a"); m.pillar(x, z, 1.2, 0x9dff9a, 1.2); play("fanfare", 0.5 * v, 1.2, 0); }
    if (type === 12) {
      if (value === 9) { m.wave(x, z, 1.5, 0xe8d0a0, 0.3); burst(a.home, 0.1, 14, 1.4, 1.5, 4); play("swing2", 0.6 * v, 0.65); }
      else if (value === 7) { m.pillar(x, z, 1.8, 0x58c8ff, 1.2); m.circle(x, z, 2.6, 0x58c8ff, 1.2); play("magic", 0.9, 0.7); if (mine) { buzz(60); world.restart(); } }
      else if (value === 8) { floats.push({ x: W / 2, y: H * 0.3, text: "DUEL!", color: "#ff6a50", life: 1.6, big: 1 }); m.circle(x, z, 4, 0xff4030, 1.6); play("growl", 0.8); buzz([40, 40, 40]); }
      else { showSpell(a, skills[a.kind * 4 + value], value === 3); if (value === 3) { world.shake = 0.3; if (mine) buzz(50); } }
    }
    if (type === 13 && value >= 10) { say(a, items[value - 10].name + "!", RARITY[items[value - 10].rarity]); m.star(x, 1.2, z, 3, RARITY[items[value - 10].rarity], 0.4); play("fanfare", 0.45 * v, 1.25, 0); }
    else if (type === 13) { say(a, value === 0 && s.open ? "+1 potion" : DROPS[value], "#8ff7ff"); m.star(x, 1, z, 2, 0x8ff7ff, 0.3); play(value === 4 ? "coin" : "heal", 0.5 * v, 1.2); }
    if (type === 15 && value === -2) { say(a, "wins the duel! +40 gold", "#ffd23a", true); m.pillar(x, z, 1.6, 0xffd23a, 1.6); play("fanfare", 0.8, 1, 0); if (mine) buzz([30, 40, 90]); }
    else if (type === 15 && value < 0) { m.star(x, 1.5, z, 3, 0xffd23a, 0.4); if (mine) play("fanfare", 0.6, 1, 0); }
    if (type === 15 && value >= 0) { say(a, items[value].name, "#ffd23a"); if (mine) play("coin", 0.7); }
  }
}

// ---------- commands: to the local core, or to the server ----------
const APPLY = { input: (a) => core.set_input(0, ...a), skill: (a) => core.use_skill(0, a[0]), pick: (a) => core.pick_hero(0, a[0]), buy: (a) => core.buy_item(0, a[0]), node: (a) => core.choose_node(a[0]),
  event: (a) => core.choose_event(a[0]), boon: (a) => core.choose_boon(a[0]), skip: () => core.skip_walk(),
  open: () => core.start_open(), equip: (a) => core.equip_item(0, a[0]), sell: (a) => core.sell_item(0, a[0]), potion: () => core.use_potion(0), talk: (a) => core.talk(0, a[0] | 0), run: (a) => core.set_run(0, a[0]), service: (a) => core.town_service(0, a[0]), dodge: () => core.dodge(0), duel: (a) => core.duel(0, a[0]), travel: (a) => core.travel(0, a[0]) };
function send(c, a = []) {
  if (net) { if (net.socket.readyState === 1) net.socket.send(JSON.stringify({ c, a })); return; }
  if (c === "again") return begin(a[0] === 1 ? seed : 0);
  if (!s || log.length >= 30000) return;
  log.push([steps, c, a]);
  APPLY[c](a); localEffects(); accept(localSnapshot());
}
function accept(next) {
  const before = s;
  s = next;
  world.update(s, MODEL_NAMES);
  world.action = s.state === 1 || s.state === 2;
  if (!before || before.state === s.state) return;
  if (s.state === 2) { world.yaw = 0; floats.push({ x: W / 2, y: H * 0.35, text: "FIGHT!", color: "#ff6a50", life: 1.4 }); play("growl", 0.7); }
  if (s.state === 5) play("fanfare", 1, 0.8, 0);
  if (s.state >= 5 && !net) verify();
  if (before.state === 2) { gen++; const g = gen; screen = "pause"; setTimeout(() => { if (g === gen) screen = "game"; }, 1100); }
}
function landscape() {
  if (!matchMedia("(pointer:coarse)").matches || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.().then(() => screen_?.orientation?.lock?.("landscape")).catch(() => {});
}
const screen_ = window.screen;
function begin(road) {
  landscape();
  const hero = s && !net ? s.heroes[0].type : favourite;
  startAudio(); net = null; gen++; screen = "game"; floats = []; log = []; steps = 0; lag = 0; verdict = ""; s = null; shownKey = "";
  seed = road || 1 + Math.floor(Math.random() * 2e9);
  world.me = 0; world.restart();
  core.set_human(0, 1); core.set_human(1, 0); core.set_human(2, 0);
  core.new_game(seed); core.fx_clear(); sent = "";
  accept(localSnapshot());
  send("pick", [hero]);
}
// Online only: the server replays a solo run through the same C++ core.
async function verify() {
  if (!location.protocol.startsWith("http")) return;
  const g = gen, hash = core.state_hash() >>> 0;
  try {
    const res = await fetch("api/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seed, steps, log }) });
    if (!res.ok) return;
    verdict = (await res.json()).hash === hash ? "Run verified by the server." : "The server could not verify this run.";
    if (g <= gen) shownKey = "";
  } catch { /* offline: the game does not depend on the server */ }
}
function connect(address, hello) {
  startAudio();
  let url;
  try {
    const base = new URL(/^\w+:\/\//.test(address) ? address : "http://" + address);
    url = `${base.protocol === "https:" || base.protocol === "wss:" ? "wss:" : "ws:"}//${base.host}/ws`;
    localStorage.setItem("server", address);
  } catch { /* storage may be unavailable */ }
  let socket;
  try { socket = new WebSocket(url); } catch { kept = null; return friends("That server address does not look right."); }
  const mine = { socket, code: "", host: 0, humans: [false, false, false] };
  const failed = (text_) => { net = null; if (kept) { ({ seed, steps, log } = kept); s = kept.s; kept = null; screen = "game"; shownKey = ""; notice(text_); } else friends(text_); };
  if (!kept) friends("Connecting… the first time can take a minute"); else notice("Opening a room… it can take a minute");
  socket.onopen = () => socket.send(JSON.stringify({ ...hello, name: myName }));
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "error") { socket.onclose = null; return failed(m.msg); }
    if (m.t === "room") { if (kept) { kept = null; setTimeout(share, 600); } net = mine; gen++; screen = "game"; s = null; floats = []; verdict = ""; shownKey = ""; sent = ""; mine.code = m.code; world.me = m.you; world.restart(); mine.guest = m.you !== m.host; }
    if (m.t === "room" || m.t === "team") { mine.host = m.host; mine.humans = m.humans; mine.names = m.names; shownKey = ""; }
    if (m.t === "s" && net === mine) { accept(decode(m.s)); playEffects(chunks(m.f)); if (mine.guest) { mine.guest = false; if (s.open) { openMenu(); $("menu").querySelector("h2").textContent = "Choose your class"; drawRoster(); } } }
  };
  socket.onclose = () => { if (screen !== "title") { if (!kept) s = null; failed("Could not reach the server, or the connection was lost."); } };
}

// ---------- panels ----------
function button(label, sub, onClick) {
  const b = document.createElement("button");
  b.textContent = label;
  if (sub) b.appendChild(document.createElement("small")).textContent = sub;
  const born = performance.now();
  b.onclick = () => { if (performance.now() - born > 250) onClick(); };
  return b;
}
const add = (tag, text) => { const e = ui.appendChild(document.createElement(tag)); if (text) e.textContent = text; return e; };
function addRow(items, column = false) { const d = add("div"); d.className = column ? "" : "row"; if (column) d.style.cssText = "display:grid;gap:6px"; d.append(...items); }
const film = $("intro");
film.src = "data:video/mp4;base64," + VIDEO;
function showFilm(on) { film.hidden = !on; if (on) film.play().catch(() => {}); else film.pause(); }
const panel = () => { ui.classList.remove("title"); ui.innerHTML = ""; ui.hidden = false; pad.hidden = true; showFilm(screen === "title" || screen === "friends"); };

// The game's own server; empty until it is online. A page opened from a server uses that server.
const SERVER = "https://cursed-caravan.onrender.com";
const home_ = () => (location.protocol.startsWith("http") ? location.origin : SERVER);
let kept = null;                                             // a solo run waiting to be carried into a room
function title() {
  screen = "title"; s = null; net = null; shownKey = ""; kept = null; panel(); ui.classList.add("title");
  add("h2", "CURSED CARAVAN");
  if (home_()) fetch(`${home_()}/api/awake`, { mode: "no-cors" }).catch(() => {});       // wake the server before anyone needs it
  const go = add("div"); go.style.cssText = "display:grid;gap:9px";
  const name = document.createElement("input"); name.placeholder = "Your name"; name.maxLength = 12; name.value = myName; name.style.cssText = "text-align:center;font-size:20px";
  name.oninput = () => { myName = name.value.replace(/[<>&]/g, "").trim().slice(0, 12); try { localStorage.setItem("name", myName); } catch {} }; name.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") begin(); };
  const solo = button("PLAY", "", () => begin()); solo.className = "big";
  go.append(name, solo, button("PLAY WITH FRIENDS", "", () => friends("")), button("SETTINGS", "", () => openMenu()));
}
function friends(message) {
  screen = "friends"; panel();
  add("h2", "Play with friends");
  add("p", message || "One player makes a room and sends the code. Up to 3 players; bots fill the empty places.");
  let saved = ""; try { saved = localStorage.getItem("server") || ""; } catch {}
  const address = document.createElement("input"); address.placeholder = "Server address"; address.value = home_() || saved;
  const code = document.createElement("input"); code.placeholder = "CODE"; code.maxLength = 4; code.style.cssText = "text-transform:uppercase;text-align:center;font-size:20px";
  const make = button("Make a room", "I send the code", () => connect(address.value.trim(), { t: "create" }));
  addRow([make, code, button("Join", "I have a code", () => connect(address.value.trim(), { t: "join", code: code.value.trim() }))]);
  if (!home_()) ui.append(address);
  addRow([button("Back", "", title)]);
}
const inviteLink = () => `${home_()}/?room=${net.code}`;
async function share() {
  const words = `Join my Cursed Caravan game! Room ${net.code}`;
  try { if (navigator.share) await navigator.share({ title: "Cursed Caravan", text: words, url: inviteLink() }); else { await navigator.clipboard.writeText(`${words} ${inviteLink()}`); notice("Link copied"); } } catch (e) { if (e?.name !== "AbortError") notice(`Tell your friend: room ${net.code}`); }
}
const notice = (text_) => floats.push({ x: W / 2, y: H * 0.3, text: text_, color: "#fff3a0", life: 2.4 });
// carry this very run online: the server replays it with the same C++ core, so nothing is lost
function invite() {
  $("menu").hidden = true;
  if (net) return share();
  if (!s || screen !== "game") return friends("");
  const server = home_();
  if (!server) return notice("Friends need the online server. It is not set up yet.");
  kept = { s, seed, steps, log };
  connect(server, { t: "create", run: { seed, steps, log } });
}
// who comes along on this task: bots, or friends
function company() {
  const box = $("talkbox"), row = document.createElement("div"); row.className = "row"; box.innerHTML = "";
  const line = (tag, text_) => (box.appendChild(document.createElement(tag)).textContent = text_);
  line("h3", "Who comes with you?");
  line("p", net ? `Room ${net.code}. ${net.humans.filter(Boolean).length} of 3 players are here. Bots fill the rest.` : "Your two bots are ready. Or bring a friend into this same game.");
  row.append(button("Go with bots", "", closeTalk), button(net ? "Send the invite again" : "Invite a friend", "", () => { closeTalk(); invite(); }));
  box.append(row);
}
function openMenu() {
  const playing = screen === "game" && s;
  $("menu").hidden = false; $("menu").querySelector("h2").textContent = playing ? "Paused" : "Settings";
  $("resume").textContent = playing ? "Back to the game" : "Done"; $("invite").hidden = $("leave").hidden = $("dev").hidden = !playing;
  $("invite").textContent = net ? `Invite a friend · room ${net.code}` : "Play with a friend"; $("fxp").hidden = $("roster").hidden = true; $("swap").hidden = !(playing && s.open); drawMenu();
}
function drawMenu() {
  const set = (id, name, on) => { $(id).textContent = `${name}: ${on ? "on" : "off"}`; $(id).classList.toggle("off", !on); };
  set("music", "Music", tuning.music); set("mute", "Sounds", !muted); set("buzz", "Vibration", tuning.buzz); $("view").textContent = "Camera: " + VIEW_NAMES[world.view];
}
let myName = ""; try { myName = localStorage.getItem("name") || ""; } catch {}
const human = (i) => i === world.me || !!(net && net.humans[i]);
const who = (i) => (i === world.me ? myName || "You" : human(i) ? net.names?.[i] || "Friend" : "Bot");
const called = (i) => (human(i) ? who(i) : heroes[s.heroes[i].type].name);                 // players by their own name, bots by their class
function company_() {
  add("p", [0, 1, 2].map((i) => `${heroes[s.heroes[i].type].name} (${who(i)}) ${s.heroes[i].hp}/${s.heroes[i].max}`).join(" · "));
}
function heroPicker() {
  const me = s.heroes[world.me];
  const grid = add("div"); grid.className = "grid heroes";
  heroes.forEach((h, i) => {
    const taken = s.heroes.some((o, k) => k !== world.me && o.type === i && o.human);
    const b = button(h.name, h.role, () => { favourite = i; send("pick", [i]); });
    b.insertAdjacentHTML("afterbegin", `<i class="hero-dot" style="background:${h.color}"></i>`); b.disabled = taken; if (me.type === i) b.className = "chosen";
    grid.append(b);
  });
  const mine = heroes[me.type];
  add("p", mine.story);
  add("p", `Attacks: ${[0, 1, 2].map((k) => skills[me.type * 4 + k].name).join(", ")}. Mega: ${skills[me.type * 4 + 3].name}.`);
}
const picture = (name) => `<img alt="" draggable="false" src="data:image/webp;base64,${IMAGES[name]}">`;
function itemButton(id, note, onClick) {
  const it = items[id], b = button(it.name, note, onClick);
  b.insertAdjacentHTML("afterbegin", picture("item" + id)); b.classList.add("item");
  b.style.borderColor = "#2a1220"; b.style.background = it.rarity === 0 ? "#fff0cf" : it.rarity === 1 ? "#bfe0ff" : "#e9c4ff";
  return b;
}
const gearLine = (me) => SLOTS.map((slot, k) => `${slot}: ${me.gear[k] >= 0 ? items[me.gear[k]].name : "empty"}`).join(" · ");
function shop(box = ui) {
  const me = s.heroes[world.me];
  box.appendChild(document.createElement("p")).textContent = `Shop · you have ${me.gold} gold`;
  const grid = box.appendChild(document.createElement("div")); grid.className = "grid";
  items.forEach((it, i) => {
    if (!it.cost) return;
    const b = itemButton(i, `${it.cost} gold · ${it.text}`, () => send("buy", [i]));
    b.disabled = me.gold < it.cost || me.gear[it.slot] === i;
    grid.append(b);
  });
}
// the inventory: hero, worn gear, sixteen bag slots, potions, the current task and the shop
let bagShown = "", picked = -1, trading = false, shelf = 0;
const BAG_SIZE = 16, SELL = (id) => 10 + items[id].rarity * 15;
function renderBag() {
  const box = $("bag"), me = s && s.heroes[world.me];
  if (box.hidden || !s) return;
  const key = [me.gear, me.bag, me.gold, me.camp, me.potions, me.max, picked, trading, shelf, s.quest, s.questOn, s.questCount].join();
  if (key === bagShown) return;
  const scroll = box.scrollTop;
  bagShown = key; box.innerHTML = "";
  const line = (tag, text_, parent = box) => { const e = parent.appendChild(document.createElement(tag)); e.textContent = text_; return e; };
  const head = line("div", ""); head.className = "head";
  line("h2", trading ? "Tarek's shop" : "Inventory", head);
  head.append(button("Close", "", () => (box.hidden = true)));
  const kind = heroes[me.type];
  line("p", `${myName ? myName + " · " : ""}${kind.name} · level ${s.level} · health ${me.hp}/${me.max} · ${me.gold} gold · ${me.potions} potion${me.potions === 1 ? "" : "s"}`);
  if (trading) {
    const tabs = line("div", ""); tabs.className = "tabs";
    SLOTS.forEach((slot, k) => { const b = button(slot, "", () => { shelf = k; renderBag(); }); if (k === shelf) b.className = "chosen"; tabs.append(b); });
    const grid = line("div", ""); grid.className = "grid";
    items.forEach((it, i) => {
      if (!it.cost || it.slot !== shelf) return;
      const worn = me.gear[it.slot] === i, b = itemButton(i, worn ? "You wear this" : `${it.cost} gold · ${it.text}`, () => send("buy", [i]));
      b.disabled = worn || me.gold < it.cost; grid.append(b);
    });
    line("p", "Rare gear from monsters is stronger. Sell what you do not need from your bag.");
    box.scrollTop = scroll; return;
  }
  const cols = line("div", ""); cols.className = "cols";
  const left = line("div", "", cols), right = line("div", "", cols);
  line("h3", "Wearing", left);
  const worn = line("div", "", left); worn.className = "slots two";
  SLOTS.forEach((slot, k) => {
    const id = me.gear[k], cell = line("button", "", worn);
    cell.className = id >= 0 ? `slot r${items[id].rarity}` : "slot empty";
    cell.innerHTML = id >= 0 ? picture("item" + id) : "";
    line("small", id >= 0 ? items[id].name : slot, cell);
    cell.onclick = () => { picked = id >= 0 ? -10 - k : -1; renderBag(); };
  });
  line("h3", `Bag ${me.bag.filter((id) => id >= 0).length}/${BAG_SIZE}`, right);
  const grid = line("div", "", right); grid.className = "slots";
  me.bag.forEach((id, k) => {
    const cell = line("button", "", grid);
    cell.className = id >= 0 ? `slot r${items[id].rarity}${picked === k ? " picked" : ""}` : "slot empty";
    if (id >= 0) cell.innerHTML = picture("item" + id);
    cell.onclick = () => { picked = id >= 0 ? k : -1; renderBag(); };
  });
  // what the chosen item does
  const id = picked >= 0 ? me.bag[picked] : picked <= -10 ? me.gear[-10 - picked] : -1;
  const about = line("div", ""); about.className = "about";
  if (id >= 0) {
    line("p", `${items[id].name} · ${SLOTS[items[id].slot] || items[id].slot} · ${items[id].text}`, about);
    if (picked >= 0) {
      const at = picked, row = line("div", "", about); row.className = "row";
      row.append(button("Wear it", "", () => { picked = -1; send("equip", [at]); }), button(`Sell for ${SELL(id)} gold`, "", () => { picked = -1; send("sell", [at]); }));
    }
  } else line("p", "Tap an item to see what it does. Monsters drop gear.", about);
  if (s.open) line("p", questLine() || "The story is done.");
  if (s.open) line("p", me.camp ? "Tarek's tent on the market street sells gear." : "The shop is in Marrow Well.");
  box.scrollTop = scroll;
}
// ---------- the story ----------
const { npcs, quests, regions } = CONTENT.map;
const person = (name) => npcs.find((p) => p.name === name);
function nearestChest() {
  const me = s.heroes[world.me], left = CONTENT.map.chests.filter((c, i) => !(s.chests >> i & 1)).sort((a, b) => Math.hypot(a[0] - me.x, a[1] - me.z) - Math.hypot(b[0] - me.x, b[1] - me.z));
  return left[0] || [0, 0];
}
function questState() {
  if (!s || !s.open || s.quest >= quests.length) return null;
  const q = quests[s.quest], ready = s.questOn && s.questCount >= q.need && s.quest < quests.length - 1;
  const at = !s.questOn || ready ? person(q.giver).at : s.boss && s.quest === quests.length - 1 ? [0, -168] : q.kind === "duel" ? person("Captain Irakli").at : q.kind === "chests" ? nearestChest() : q.to || regions[q.region].at || [0, -168];
  return { q, ready, at };
}
function questLine() {
  const now = questState();
  if (s.boss) return "Kill The Curse Bearer in the castle, far north";
  if (!now) return "";
  const { q, ready } = now;
  return !s.questOn ? `Talk to ${q.giver}` : ready ? `Return to ${q.giver} for your reward` : q.goal ? `${q.goal}${q.need > 1 ? ` ${s.questCount}/${q.need}` : ""}` : `${q.title}: ${s.questCount}/${q.need} at ${regions[q.region].name}`;
}
let talking = null, said = 0;
function closeTalk() { talking = null; $("talkbox").hidden = true; }
function openTalk() {
  const name = world.near();
  if (!name) { if (world.gate() >= 0) { talking = "gate"; renderGate(); } return; }
  talking = name; renderTalk();
}
// the stone gates: a quick way across the country
function renderGate() {
  const box = $("talkbox"), here = world.gate(), row = document.createElement("div"); box.innerHTML = ""; box.hidden = false; row.className = "row"; row.style.gridAutoFlow = "row"; row.style.gridTemplateColumns = "repeat(3,1fr)";
  box.appendChild(document.createElement("h3")).textContent = "The stone gate hums. Where to?";
  CONTENT.map.gates.forEach(([name], i) => {
    if (i === here) return;
    const shut = i === CONTENT.map.gates.length - 1 && s.quest < quests.length - 1;
    const b = button(name, shut ? "opens at the end of the story" : "", () => { const from = { ...s.heroes[world.me] }; send("travel", [i]); closeTalk(); setTimeout(() => { if (s && Math.hypot(s.heroes[world.me].x - from.x, s.heroes[world.me].z - from.z) < 4) notice("Not while monsters are close"); }, 400); });
    b.disabled = shut; row.append(b);
  });
  row.append(button("Stay", "", closeTalk)); box.append(row);
}
function renderTalk() {
  const box = $("talkbox"), who_ = person(talking), now = questState();
  box.innerHTML = ""; box.hidden = false;
  const line = (tag, text_) => { const e = box.appendChild(document.createElement(tag)); e.textContent = text_; return e; };
  line("h3", talking);
  const row = document.createElement("div"); row.className = "row";
  if (now && now.q.giver === talking && (!s.questOn || now.ready)) {
    line("p", now.ready ? now.q.done : now.q.ask);
    line("small", `Reward: ${now.q.gold} gold${now.q.potions ? `, ${now.q.potions} potion${now.q.potions === 1 ? "" : "s"}` : ""}${now.q.other ? `, and ${now.q.item} or ${now.q.other}` : now.q.item ? `, ${now.q.item}` : ""}`);
    const text_ = (name) => items.find((it) => it.name === name)?.text || "";
    if (now.ready && now.q.other) [now.q.item, now.q.other].forEach((name, k) => row.append(button(name, text_(name), () => { send("talk", [k]); closeTalk(); })));
    else row.append(button(now.ready ? "Take the reward" : "I will do it", "", () => { send("talk", [0]); if (!now.ready) return company(); closeTalk(); }));
    row.append(button("Not now", "", closeTalk));
  } else {
    const after = CONTENT.map.later[talking], lines = after && s.quest >= after[0] ? [after[1]] : who_.lines;
    line("p", lines[said % lines.length]);
    const me = s.heroes[world.me], deal = (label, note_, price, what, ok = true) => { const b = button(label, note_, () => { send("service", [what]); play(price ? "coin" : "heal", 0.7); renderTalk(); }); b.disabled = !ok || me.gold < price; row.append(b); };
    if (who_.shop) row.append(button("Show me your goods", `You have ${me.gold} gold`, () => { closeTalk(); trading = true; bagShown = ""; $("bag").hidden = false; renderBag(); play("page", 0.8); }));
    for (const what of who_.service || []) {
      if (what === 0) deal("Rest", "Free, full health", 0, 0, me.hp < me.max);
      if (what === 1) deal("Buy back a life", `100 gold · ${s.lives}/9`, 100, 1, s.lives < 9);
      if (what === 2) deal(me.keen >= 5 ? "Sharp as it gets" : "Sharpen my weapon", me.keen >= 5 ? "+30 attack" : `${80 + me.keen * 60} gold · +6 attack (${me.keen}/5)`, 80 + me.keen * 60, 2, me.keen < 5);
      if (what === 3) deal("Hot meal", "40 gold · fast and strong for 90 s", 40, 3);
    }
    if (who_.duel) s.heroes.forEach((h, i) => { if (i !== world.me) row.append(button(`Fight ${called(i)}`, net && net.humans[i] ? "your friend" : "bot", () => { send("duel", [i]); closeTalk(); if (net && net.humans[i]) notice("Asked. Your friend must accept."); })); });
    if (!row.children.length) row.append(button("Go on", "", () => { said++; renderTalk(); }));
    row.append(button("Goodbye", "", closeTalk));
  }
  box.append(row);
}
let region = "";
function story() {
  const me = s.heroes[world.me], now = questState();
  world.giver(now && (!s.questOn || now.ready) ? now.q.giver : "");
  world.night(s.open && s.state === 5);
  if (!s.open) { $("quest").hidden = true; $("talk").hidden = true; closeTalk(); return; }
  const near = me.hp > 0 ? world.near() : null;
  const gate = near || me.hp <= 0 ? -1 : world.gate();
  $("talk").hidden = (!near && gate < 0) || !!talking || !$("bag").hidden || me.duel >= 0;
  $("talk").textContent = near ? `Talk to ${near}` : "Use the stone gate";
  if (talking && (talking === "gate" ? gate < 0 : near !== talking)) closeTalk();
  if (trading && near !== "Tarek the trader") { trading = false; $("bag").hidden = true; }
  const asks = s.heroes.findIndex((h, i) => i !== world.me && h.duel === world.me && me.duel !== i);
  $("accept").hidden = asks < 0; if (asks >= 0) { $("accept").textContent = `Accept duel with ${called(asks)}`; $("accept").onclick = () => send("duel", [asks]); }
  const goal = questLine(), away = now ? Math.round(Math.hypot(now.at[0] - me.x, now.at[1] - me.z)) : s.boss ? Math.round(Math.hypot(me.x, me.z + 168)) : 0;
  const label = goal && away > 6 ? `${goal} · ${away} m` : goal;
  $("quest").hidden = !label || !!talking;
  if ($("quest").textContent !== label) $("quest").textContent = label;
  // the name of the place as you enter it
  const here = Math.hypot(me.x, me.z - 12) < 38 ? "Marrow Well" : me.z < -141 && Math.abs(me.x) < 56 ? "Castle of Azhar" : (regions.find((r) => r.at && Math.hypot(me.x - r.at[0], me.z - r.at[1]) < 26) || { name: "" }).name;
  if (here && here !== region) floats.push({ x: W / 2, y: H * 0.4, text: here, color: "#ffd27a", life: 1.8, big: 1 });
  region = here || region;
}
// the whole country, opened by tapping the round map
function bigMap() {
  if (!atlas || !s?.open) return;
  const left = -96, top = -200, wide = 192, tall = 256, k = Math.min((W - 40) / wide, (H - 24) / tall);
  const ox = W / 2 - (left + wide / 2) * k, oy = H / 2 - (top + tall / 2) * k, px = (x) => ox + x * k, py = (z) => oy + z * k;
  ctx.fillStyle = "#2a1220"; ctx.fillRect(px(left) - 5, py(top) - 5, wide * k + 10, tall * k + 10);
  ctx.fillStyle = "#e8b872"; ctx.fillRect(px(left), py(top), wide * k, tall * k);
  const area = (x, z, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(px(x), py(z), r * k, 0, 7); ctx.fill(); };
  area(0, 12, 40, "#c98a5a"); area(-60, -30, 30, "#8aa040"); area(-58, -95, 24, "#a07848"); area(60, -50, 24, "#8a80b0"); area(60, -112, 24, "#b09a80");
  ctx.fillStyle = "#8a7a70"; ctx.fillRect(px(-56), py(-196), 112 * k, 56 * k);
  for (const [x, z, r] of CONTENT.map.solids) area(x, z, r, "#5a3a30");
  for (const f of s.foes) if (f.on && f.hp > 0) area(f.x, f.z, 1.8, "#ff3a2a");
  for (const p of npcs) area(p.at[0], p.at[1], 1.4, "#ffffff");
  for (const [, x, z] of CONTENT.map.gates) area(x, z, 2.2, "#58c8ff");
  s.heroes.forEach((h, i) => area(h.x, h.z, i === world.me ? 3.2 : 2.4, heroes[h.type].color));
  const now = questState();
  if (now) { const pulse = 4 + Math.sin(time * 6); ctx.strokeStyle = "#ffd23a"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(px(now.at[0]), py(now.at[1]), pulse * k, 0, 7); ctx.stroke(); }
  text("Marrow Well", px(0), py(46), "#fff", 13);
  text("Castle of Azhar", px(0), py(-172), "#fff", 13);
  for (const r of regions) if (r.at) text(r.name, px(r.at[0]), py(r.at[1] - 14), "#fff", 12);
  text("tap to close", px(70), py(46), "#fff3a0", 12);
}
let atlas = false;
function renderPanel() {
  panel();
  const state = s.state;
  if (state === 0) {
    const start = s.day === 1 && s.tick === 0;
    if (start) {
      add("h2", net ? "Your room" : "Choose your class");
      if (net) {
        add("div", net.code).className = "code";
        const seats = add("div"); seats.className = "seats";
        s.heroes.forEach((h, i) => { const d = seats.appendChild(document.createElement("div")); d.textContent = human(i) ? `${who(i)} · ${heroes[h.type].name}` : `${heroes[h.type].name} · bot`; d.style.color = heroes[h.type].color; });
        addRow([button("Send invite", "", share)]);
      }
      heroPicker();
      if (!net || world.me === net.host) {
        const go = button("START", net ? "Friends can still join later" : "Two bots come with you", () => { send("open"); if (!net && s.open) world.flyover(11); }); go.className = "big"; ui.append(go);
        addRow([...s.nodes.map((n, i) => button(`Six-day road: ${NODES[n][0]}`, "", () => send("node", [i])))]);
      } else add("p", "The room owner starts the game.");
    } else {
      add("h2", s.day === 6 ? "The end of the pass" : "Which road?");
      if (net) add("p", `Room code ${net.code}. Friends can join at any time.`);
      const opts = s.day === 6 ? [s.nodes[0]] : s.nodes;
      addRow(opts.map((n, i) => button(NODES[n][0], NODES[n][1], () => send("node", [i]))));
      company_(); shop();
    }
  } else if (state === 3) {
    const e = events[s.event];
    add("h2", e.title); add("p", e.text);
    addRow(e.choices.map((c, i) => button(c.text, "", () => send("event", [i]))), true);
  } else if (state === 4) {
    add("h2", "Victory. Take one reward");
    addRow(s.boons.map((b, i) => button(BOONS[b][0], BOONS[b][1], () => send("boon", [i]))), true);
  } else {
    const won = state === 5;
    add("h2", won ? "The curse is broken" : "The caravan is lost");
    add("p", won ? `The company came through. ${s.kills} enemies fell.` : s.open ? `The Curse Bearer still stands. ${s.kills} enemies fell.` : `You reached day ${s.day} of 6 and defeated ${s.kills} enemies.`);
    if (verdict) add("p", verdict);
    if (net && world.me !== net.host) add("p", "Waiting for the room owner to start again.");
    else addRow([button("Same road", "Try another plan", () => send("again", [1])), button("New road", "Fresh journey", () => send("again", [0]))]);
    addRow([button("Main menu", "", () => { if (net) { net.socket.onclose = null; net.socket.close(); } title(); })]);
  }
}
function refresh() {
  if (screen !== "game" || !s) return;
  const action = s.state === 1 || s.state === 2;
  const key = action ? "action" : [s.state, s.day, s.event, s.boons, verdict, net && [net.host, net.humans], s.heroes.map((h) => [h.type, h.gold, h.gear])].join();
  if (key !== shownKey) {
    shownKey = key;
    showFilm(false);
    if (action) { ui.hidden = true; pad.hidden = false; } else renderPanel();
  }
  const chip = (icon, value) => `<span class="chip">${icon ? ICONS[icon] : ""}${value}</span>`;
  const chips = (net ? chip("", net.code) : "") + (s.open ? chip("meteor", s.boss ? "BOSS" : `${Math.min(s.quest + 1, quests.length)}/${quests.length}`) + chip("heal", s.lives) : chip("day", `Day ${s.day}/6`) + chip("food", s.food) + chip("wagon", s.wagon)) + chip("level", `Lv ${s.level}`) + chip("gold", s.heroes[world.me].gold);
  if ($("stats").dataset.v !== chips) { $("stats").dataset.v = chips; $("stats").innerHTML = chips; }
  if (!action) { $("bag").hidden = true; $("quest").hidden = true; $("talk").hidden = true; closeTalk(); atlas = false; return; }
  const me = s.heroes[world.me], travel = s.state === 1;
  pad.classList.toggle("flying", world.flying());
  renderBag();
  story();
  $("app").classList.toggle("clean", world.flying() || atlas);
  $("bagbtn").hidden = false; $("potion").hidden = !s.open || me.hp <= 0;
  const flask = `${art("potion")}<span>${me.potions}</span>`, arm = weaponArt(me);
  if ($("hit").dataset.v !== arm) { $("hit").dataset.v = arm; $("hit").innerHTML = arm; }
  if ($("potion").dataset.v !== flask) { $("potion").dataset.v = flask; $("potion").innerHTML = flask; }
  $("hit").hidden = travel || me.hp <= 0; $("dodge").hidden = !s.open || me.hp <= 0;
  pad.classList.toggle("busy", !!talking || !$("bag").hidden);
  $("skip").style.display = travel && (!net || world.me === net.host) ? "block" : "none";
  $("hint").textContent = travel ? `Walk to the light: ${Math.ceil(Math.hypot(s.goalX - me.x, s.goalZ - me.z))} m`
    : me.hp <= 0 ? (me.revive ? `A friend is helping you: ${me.revive}%` : s.open ? (s.lives ? `Back on your feet in ${me.down}s` : "No lives left. A teammate can help you up.") : "You are down. A teammate can help you up.")
    : me.duel >= 0 && s.heroes[me.duel].duel === world.me ? `Duel with ${called(me.duel)}: ${s.heroes[me.duel].hp}/${s.heroes[me.duel].max}` : s.open && me.camp ? "Town: you are safe and healing" : "";
  for (let k = 0; k < 4; k++) {
    const b = $("sk" + k), sk = skills[me.type * 4 + k], wait = Math.ceil(me.cd[k] / 30), empty = k === 3 && me.ult < 100;
    const inside = `${icon(sk)}${wait ? `<b>${wait}</b>` : ""}`;
    b.hidden = travel || me.hp <= 0; b.setAttribute("aria-label", sk.name);
    if (b.dataset.v !== inside) { b.dataset.v = inside; b.innerHTML = inside; }
    b.classList.toggle("cool", wait > 0 || empty);
    b.classList.toggle("ready", k === 3 && !wait && !empty);
    b.style.setProperty("--c", COLORS[sk.effect]);
    b.style.setProperty("--left", `${empty ? 100 - me.ult : Math.min(100, (me.cd[k] / (sk.cooldown * 30)) * 100)}%`);
  }
}

// ---------- controls ----------
const stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 }, keys = new Set();
let ranAt = 0, taught = false, look = null, hitDown = false, sent = "", sentAt = 0;
canvas.addEventListener("pointerdown", (e) => {
  startAudio();
  const r = canvas.getBoundingClientRect(), left = e.clientX - r.left < r.width * 0.55;
  canvas.setPointerCapture(e.pointerId);
  if (left && stick.id === null) Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
  else if (!look) look = { id: e.pointerId, x: e.clientX };
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId === stick.id) {
    const dx = (e.clientX - stick.ox) / 50, dy = (e.clientY - stick.oy) / 50, l = Math.max(1, Math.hypot(dx, dy));
    stick.x = dx / l; stick.y = dy / l; stick.far = Math.hypot(dx, dy) > 1.5;          // push further than a walk needs: run
  } else if (look && e.pointerId === look.id) { world.yaw -= (e.clientX - look.x) * 0.008; look.x = e.clientX; lastLook = time; }
});
const release = (e) => { if (e.pointerId === stick.id) Object.assign(stick, { id: null, x: 0, y: 0 }); if (look && e.pointerId === look.id) look = null; };
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);
function hold(id, down, up) {
  const b = $(id);
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); startAudio(); b.classList.add("down"); b.setPointerCapture(e.pointerId); down(); });
  for (const name of ["pointerup", "pointercancel"]) b.addEventListener(name, () => { b.classList.remove("down"); up?.(); });
}
hold("hit", () => (hitDown = true), () => (hitDown = false));
for (let k = 0; k < 4; k++) hold("sk" + k, () => send("skill", [k]));
hold("skip", () => send("skip"));
hold("potion", () => send("potion"));
$("talk").onclick = openTalk;
canvas.addEventListener("pointerdown", (e) => {                 // tap the round map for the whole country, tap again to close
  if (world.flying()) { world.flyover(0); return; }
  const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (atlas) atlas = false;
  else if (s?.open && Math.hypot(x - 56, y - 88) < 50) atlas = true;
});
$("bagbtn").onclick = () => { closeTalk(); picked = -1; trading = false; play("page", 0.8); bagShown = ""; $("bag").hidden = !$("bag").hidden; renderBag(); };
addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === " ") e.preventDefault();
  if (!e.repeat && "1234".includes(k)) send("skill", [Number(k) - 1]);
  if (!e.repeat && k === "v") $("view").click();
  if (!e.repeat && (k === "b" || k === "i") && s) $("bagbtn").click();
  if (!e.repeat && k === "f") openTalk();
  if (!e.repeat && k === "m") atlas = !atlas;
  if (!e.repeat && k === "h") send("potion");
 
  if (!e.repeat && k === "c" && s?.open) send("dodge");
  if (k === "escape") $("menu").hidden ? openMenu() : ($("menu").hidden = true);
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => { keys.clear(); hitDown = false; Object.assign(stick, { id: null, x: 0, y: 0 }); });
// Turn stick + camera direction into world movement, and send it only when it changes.
function controls(dt) {
  if (!s || screen !== "game" || (s.state !== 1 && s.state !== 2)) return;
  const sx = stick.x + (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  const sy = stick.y + (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
  world.yaw += ((keys.has("q") ? 1 : 0) - (keys.has("e") ? 1 : 0)) * dt * 2;
  const me = s.heroes[world.me];
  // while you stand still the camera turns gently to the nearest enemy
  if (s.state === 2 && !sx && !sy && !look && time - lastLook > 1.5) {
    let best = null;
    for (const f of s.foes) if (f.on && f.hp > 0 && (!best || Math.hypot(f.x - me.x, f.z - me.z) < Math.hypot(best.x - me.x, best.z - me.z))) best = f;
    if (best && Math.hypot(best.x - me.x, best.z - me.z) < 18) { const want = Math.atan2(me.x - best.x, me.z - best.z); world.yaw += Math.atan2(Math.sin(want - world.yaw), Math.cos(want - world.yaw)) * Math.min(1, dt * 1.5); }
  }
  const cos = Math.cos(world.yaw), sin = Math.sin(world.yaw);
  let mx = cos * sx + sin * sy, mz = -sin * sx + cos * sy;
  const l = Math.max(1, Math.hypot(mx, mz));
  const input = [Math.round((mx / l) * 10) * 10, Math.round((mz / l) * 10) * 10, hitDown || keys.has(" ") || keys.has("j") ? 1 : 0];
  const run = s.open && (stick.id !== null ? !!stick.far : keys.has("shift"));
  if (s.open && run !== !!me.run && time - ranAt > 0.2) { ranAt = time; send("run", [run ? 1 : 0]); }
  if (s.open && !taught && (sx || sy)) { taught = true; notice(matchMedia("(pointer:coarse)").matches ? "Push further to run" : "Hold Shift to run, C to dodge"); }
  if (input.join() !== sent && time - sentAt > 0.045) { sent = input.join(); sentAt = time; send("input", input); }
}
$("hit").setAttribute("aria-label", "Attack");
$("bagbtn").innerHTML = art("bag"); $("bagbtn").setAttribute("aria-label", "Bag"); $("potion").setAttribute("aria-label", "Potion"); $("dodge").innerHTML = art("sk_dodge"); $("dodge").setAttribute("aria-label", "Dodge");
hold("dodge", () => send("dodge"));
$("view").onclick = () => { world.view = VIEWS[(VIEWS.indexOf(world.view) + 1) % 3]; drawMenu(); try { localStorage.setItem("view", world.view); } catch {} };
$("menub").onclick = () => { startAudio(); play("click"); openMenu(); };
$("resume").onclick = () => ($("menu").hidden = true);
$("invite").onclick = invite;
// another hero while you stand in town; gear, gold and the story stay
function drawRoster() {
  const me = s.heroes[world.me];
  $("roster").hidden = false; $("fxp").hidden = true;
  $("roster").replaceChildren(...heroes.map((h, i) => {
    const taken = s.heroes.some((o, k) => k !== world.me && o.type === i && o.human), b = button(h.name, h.role, () => { if (!me.camp) return notice("Go back to town to change hero"); send("pick", [i]); setTimeout(() => { if (s) drawRoster(); }, net ? 250 : 0); });
    b.disabled = taken || !me.camp; if (me.type === i) b.className = "chosen"; return b;
  }));
}
$("swap").onclick = drawRoster;
$("music").onclick = () => { tuning.music = !tuning.music; keepTuning(); drawMenu(); };
$("mute").onclick = () => { muted = !muted; keepTuning(); drawMenu(); };
$("buzz").onclick = () => { tuning.buzz = !tuning.buzz; keepTuning(); drawMenu(); buzz(40); };
$("leave").onclick = () => { $("menu").hidden = true; $("bag").hidden = true; closeTalk(); if (net) { net.socket.onclose = null; net.socket.close(); } title(); };
addEventListener("click", (e) => { if (e.target.closest?.("#ui button, #menu button, #talkbox button, #bag button")) play("click", 0.5); });
// FX panel: each graphics step can be switched off and on to see what it adds
function drawFX() {
  const rows = [["all", "All on / off"], ...world.effects];
  const all = world.effects.every(([k]) => world.fx.on[k]);
  $("fxp").replaceChildren(...rows.map(([key, name]) => {
    const b = document.createElement("button"), on = key === "all" ? all : world.fx.on[key];
    b.textContent = `${on ? "✓ " : ""}${name}`; b.className = on ? "" : "off";
    b.onclick = () => {
      tuned = true;                                                     // the player decides now, not the frame counter
      if (key === "all") world.effects.forEach(([k]) => world.fx.set(k, !all)); else world.fx.set(key, !on);
      drawFX();
    };
    return b;
  }));
}
let tuned = false;
$("fxb").onclick = () => { $("fxp").hidden = !$("fxp").hidden; if (!$("fxp").hidden) drawFX(); };
$("dev").onclick = () => { const d = $("debug"); d.hidden = !d.hidden; storm = !d.hidden; };   // developer view doubles as the stress test

// ---------- labels, minimap and particles, painted over the 3D view ----------
function pill(x, y, w, h, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill(); }
function bar(x, y, hp, max, shield, color, wide = 52) {
  pill(x - wide / 2 - 3, y - 3, wide + 6, 13, "#2a1220");
  pill(x - wide / 2, y, wide, 7, "#5b4257");
  const w = wide * Math.max(0, hp / max);
  if (w > 0) { pill(x - wide / 2, y, Math.max(7, w), 7, color); pill(x - wide / 2 + 2, y + 1, Math.max(3, w - 4), 2, "#fff8"); }
  if (shield) pill(x - wide / 2, y - 6, wide * Math.min(1, shield / max), 4, "#8fe3ff");
}
function text(t, x, y, color, size = 12) {
  ctx.font = `700 ${size}px Toon, system-ui`; ctx.textAlign = "center"; ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(4, size / 4); ctx.strokeStyle = "#2a1220";
  ctx.strokeText(t, x, y + 1.5); ctx.strokeText(t, x, y); ctx.fillStyle = color; ctx.fillText(t, x, y);
}
function labels() {
  if (!s || !world.action) return;
  s.heroes.forEach((h, i) => {
    const a = world.heroes[i];
    if (!a.root.visible) return;
    const [x, y, seen] = screenAt(a.home, h.hp > 0 ? 2.3 : 0.7);
    if (!seen) return;
    if (h.hp <= 0) return text(h.revive ? `helping ${h.revive}%` : "DOWN: stand close", x, y, "#ff8a7a", 12);
  });
  team();
  s.foes.forEach((f, i) => {
    const a = world.foes[i];
    if (!f.on || f.hp <= 0 || !a) return;
    if (s.open && Math.hypot(f.x - s.heroes[world.me].x, f.z - s.heroes[world.me].z) > 26) return;
    const e = enemies[f.type], [x, y, seen] = screenAt(a.home, (e.model === "jackal" || e.model === "wolf" ? 1.7 : 2.5) * a.size);
    if (!seen) return;
    bar(x, y, f.hp, f.max, 0, "#ff5a4a", e.tier > 1 ? 80 : 46);
    if (e.tier > 1) text(e.name, x, y - 4, "#ffd0c0", 12);
    if (f.stun) text("✶ stunned", x, y + 19, "#fff3a0");
    if (f.burn && Math.random() < 0.3) { burst(a.home, 1, 3, 0.6, 3, 0); }
  });
}
// the team's health sits under the small map, so nothing covers the heroes
function team() {
  const order = [world.me, ...s.heroes.map((_, i) => i).filter((i) => i !== world.me)];
  order.forEach((i, row) => {
    const h = s.heroes[i];
    if (!h || !world.heroes[i].root.visible) return;
    const y = 150 + row * 30;
    text(human(i) ? (i === world.me && !myName ? heroes[h.type].name : who(i)) : `${heroes[h.type].name} · bot`, 56, y, heroes[h.type].color, 12);
    bar(56, y + 6, Math.max(0, h.hp), h.max, h.shield, i === world.me ? "#ffe27a" : "#7ee081", 80);
  });
}
function peopleLabels() {
  if (!s?.open) return;
  const me = s.heroes[world.me];
  for (const p of world.people()) {
    if (Math.hypot(p.x - me.x, p.z - me.z) > 16) continue;
    const [x, y, seen] = screenAt(p.root.position, 2.25 * (p.spec.size || 1));
    if (seen) text(p.spec.name, x, y, "#fff3c0", 12);
  }
}
function minimap() {
  if (!s || !world.action) return;
  const me = s.heroes[world.me], R = 44, cx = R + 12, cy = 44 + R, scale = R / (s.open ? 48 : 16);
  ctx.fillStyle = "#2a1220"; ctx.beginPath(); ctx.arc(cx, cy + 4, R + 4, 0, 7); ctx.fill();
  ctx.fillStyle = "#f2c27a"; ctx.strokeStyle = "#2a1220"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill(); ctx.stroke();
  const cos = Math.cos(world.yaw), sin = Math.sin(world.yaw);
  const dot = (x, z, r, color) => {
    const dx = x - me.x, dz = z - me.z;
    let px = (cos * dx - sin * dz) * scale, py = (sin * dx + cos * dz) * scale;
    const l = Math.hypot(px, py), limit = R - 5;
    if (l > limit) { px *= limit / l; py *= limit / l; }
    ctx.fillStyle = color; ctx.strokeStyle = "#2a1220"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx + px, cy + py, r + 0.5, 0, 7); ctx.fill(); ctx.stroke();
  };
  dot(s.wagonX, s.wagonZ, 4, "#c9a06a");
  const now = questState();
  if (now) dot(now.at[0], now.at[1], 5, "#ffd23a");
  else if (s.boss) dot(0, -168, 5, "#ffd23a");
  if (s.open) for (const q of s.drops) if (q.on && q.kind >= 10) dot(q.x, q.z, 2.5, RARITY[items[q.kind - 10].rarity]);
  if (s.state === 1) dot(s.goalX, s.goalZ, 5, "#ffb030");
  for (const f of s.foes) if (f.on && f.hp > 0 && (!s.open || Math.hypot(f.x - me.x, f.z - me.z) < 48)) dot(f.x, f.z, 3.5, "#ff4a3a");
  s.heroes.forEach((h, i) => dot(h.x, h.z, i === world.me ? 4.5 : 3.5, h.hp > 0 ? heroes[h.type].color : "#666"));
}
function draw(dt) {
  time += dt;
  world.render(dt, time, s ? s.day : 1);
  ctx.clearRect(0, 0, W, H);
  if (!world.flying()) { labels(); peopleLabels(); }
  const around = s ? s.heroes[world.me] : { x: 0, z: 0 };
  if (storm) core.emit(around.x, 3, around.z - 3, 160, 5, 6, 0);
  else if (Math.random() < 0.4) core.emit(around.x + (Math.random() - 0.5) * 16, 0.2, around.z - Math.random() * 14, 1, 1, 1, 4);
  const t0 = performance.now();
  alive = core.physics();
  physicsMs = physicsMs * 0.9 + (performance.now() - t0) * 0.1;
  world.dust(new Float32Array(core.memory.buffer, core.particles(), alive * 5), alive);
  for (const q of floats) {
    q.y -= 32 * dt; q.life -= dt;
    ctx.globalAlpha = Math.max(0, Math.min(1, q.life * 1.5));
    text(q.text, q.x, q.y, q.color, q.text === "FIGHT!" ? 34 : q.big ? 28 : 17);
  }
  ctx.globalAlpha = 1; floats = floats.filter((q) => q.life > 0);
  if (world.flying()) { text("Marrow Well. The sun has not set for eleven days.", W / 2, H - 46, "#fff3c0", 18); text("tap to skip", W / 2, H - 20, "#fff", 12); }
  else { minimap(); if (atlas) bigMap(); }
}

let last = performance.now(), frames = 60, slow = 0;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); }
  W = r.width; H = r.height; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); world.resize(Math.round(W), Math.round(H));
  if (slow > 4 && !tuned) { world.lite(); slow = 0; }                    // before drawing: a new picture size clears the screen
  controls(dt);
  if (!net && s && screen === "game" && $("menu").hidden) {             // solo: advance the core at a fixed 30 steps a second
    lag = Math.min(lag + dt, 0.25);
    while (lag >= 1 / 30) { lag -= 1 / 30; if (s.state === 1 || s.state === 2) { core.step(); steps++; localEffects(); accept(localSnapshot()); } }
  }
  mixer(dt);
  draw(dt);
  refresh();
  frames = frames * 0.95 + (1 / Math.max(dt, 0.001)) * 0.05;
  slow = frames < 32 && !document.hidden ? slow + dt : 0;
  if (storm) $("debug").textContent = `C++ particles ${alive}\nphysics ${physicsMs.toFixed(2)} ms\n3D triangles ${world.stats?.triangles}\ndraw calls ${world.stats?.calls}\nfps ${frames.toFixed(0)}\n${net ? "server game " + net.code : "state hash " + (core.state_hash() >>> 0).toString(16) + "\nseed " + seed}`;
  requestAnimationFrame(frame);
}
world.items = items;
title();
{ const room = new URLSearchParams(location.search).get("room"); if (room && home_()) connect(home_(), { t: "join", code: room }); }
requestAnimationFrame(frame);
})();
