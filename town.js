// The bazaar town, built from code: sandstone houses with arches and domes, cloth over the streets,
// lantern strings, market stalls and a great gate. Everything is merged by material, so it is cheap to draw.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function buildTown(map, { plaster, plasterNormal, grow, plants, wood, woodNormal, block, blockNormal, tile, tileNormal, rough }) {
  const lamps = [];
  let seed = 7;
  const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const pick = (list) => list[Math.floor(rnd(0, list.length - 0.001))];

  function paint(w, h, draw) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"));
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  const weave = paint(128, 64, (g) => {                          // striped cloth; the material colour tints it
    g.fillStyle = "#fff"; g.fillRect(0, 0, 128, 64);
    g.fillStyle = "#e9d3b0"; for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 16, 64);
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(90,50,30,${rnd(0.04, 0.14)})`; g.fillRect(rnd(0, 128), rnd(0, 64), rnd(1, 6), 1); }
  });
  const rugArt = paint(128, 192, (g) => {
    g.fillStyle = "#9c2f2a"; g.fillRect(0, 0, 128, 192);
    ["#e6b54a", "#1f5f73", "#f0e0c0"].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 6; g.strokeRect(8 + i * 9, 8 + i * 9, 112 - i * 18, 176 - i * 18); });
    for (let y = 48; y < 160; y += 34) { g.fillStyle = "#e6b54a"; g.beginPath(); g.moveTo(64, y - 14); g.lineTo(86, y); g.lineTo(64, y + 14); g.lineTo(42, y); g.fill(); g.fillStyle = "#1f5f73"; g.fillRect(59, y - 4, 10, 8); }
  });

  const buckets = new Map();                                      // one merged mesh per material
  function material(key, make) { if (!buckets.has(key)) buckets.set(key, { mat: make(), parts: [] }); return buckets.get(key); }
  // windows and doors are painted here, one picture each: colour, and what shines from inside
  function opening(kind, lit) {
    const W = 128, H = 224, light = document.createElement("canvas"); light.width = W; light.height = H;
    const l = light.getContext("2d"); l.fillStyle = "#000"; l.fillRect(0, 0, W, H);
    const map = paint(W, H, (g) => {
      const room = g.createLinearGradient(0, 0, 0, H);
      if (lit) { room.addColorStop(0, "#5c2c14"); room.addColorStop(0.55, "#d9822e"); room.addColorStop(1, "#8a431c"); } else { room.addColorStop(0, "#8fa3ac"); room.addColorStop(0.4, "#4a5a66"); room.addColorStop(1, "#1c1a20"); }
      g.fillStyle = room; g.fillRect(0, 0, W, H);
      if (!lit) { g.fillStyle = "rgba(255,235,205,.22)"; g.beginPath(); g.moveTo(10, 0); g.lineTo(62, 0); g.lineTo(0, 120); g.lineTo(0, 24); g.fill(); g.beginPath(); g.moveTo(84, 0); g.lineTo(98, 0); g.lineTo(10, 200); g.lineTo(0, 194); g.fill(); }
      if (kind === "curtain") for (const side of [0, 1]) for (let i = 0; i < 9; i++) {           // drawn to the sides, in folds
        const x = side ? W - i * 5 - 5 : i * 5, shade = 0.55 + 0.45 * Math.abs(Math.sin(i * 1.3)); g.fillStyle = `rgb(${190 * shade | 0},${72 * shade | 0},${50 * shade | 0})`;
        g.beginPath(); g.moveTo(x + (side ? -10 : 10), 0); g.lineTo(x + (side ? -4 : 16), 0); g.quadraticCurveTo(x, H * 0.6, x + (side ? 3 : 0), H); g.lineTo(x + (side ? 9 : -4), H); g.fill();
      }
      l.globalAlpha = lit ? 0.85 : 0; l.drawImage(g.canvas, 0, 0); l.globalAlpha = 1;
      const bar = (x, y, w, h) => { g.fillStyle = "#4a2c18"; g.fillRect(x, y, w, h); g.fillStyle = "rgba(255,200,140,.35)"; g.fillRect(x, y, w > h ? w : 1.5, w > h ? 1.5 : h); g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(w > h ? x : x + w, w > h ? y + h : y, w > h ? w : 2, w > h ? 3 : h); l.fillStyle = "#000"; l.fillRect(x, y, w, h); };
      if (kind === "screen") {                                       // a turned wooden screen: diagonal lattice
        for (const c of [g, l]) { c.lineWidth = 6; c.strokeStyle = c === g ? "#5e3a20" : "#000"; for (let k = -H; k < W + H; k += 21) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + H, H); c.moveTo(k, 0); c.lineTo(k - H, H); c.stroke(); } }
        g.lineWidth = 1.2; g.strokeStyle = "rgba(255,205,150,.4)"; for (let k = -H; k < W + H; k += 21) { g.beginPath(); g.moveTo(k - 3, 0); g.lineTo(k - 3 + H, H); g.stroke(); }
      } else { bar(W / 2 - 4, 0, 8, H); for (const y of [0.3, 0.55, 0.8]) bar(0, H * y, W, 6); }
      bar(0, 0, 7, H); bar(W - 9, 0, 7, H); bar(0, H - 10, W, 10);
      const dark = g.createLinearGradient(0, 0, 0, 60); dark.addColorStop(0, "rgba(10,5,5,.65)"); dark.addColorStop(1, "rgba(10,5,5,0)"); g.fillStyle = dark; g.fillRect(0, 0, W, 60);   // the frame's shadow
    });
    const shine = new THREE.CanvasTexture(light); shine.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map, emissiveMap: shine, emissive: 0xffffff, emissiveIntensity: lit ? 0.75 : 0, roughness: kind === "screen" ? 0.7 : 0.18, metalness: kind === "screen" ? 0 : 0.25 });
  }
  const PANES = [["glass", 0], ["glass", 1], ["curtain", 0], ["curtain", 1], ["screen", 0], ["screen", 1]];
  const pane = (k) => material("pane" + k, () => opening(...PANES[k]));
  const DOORS = ["#7a4a28", "#2c6470", "#5d3a22"];
  const door = (k) => material("door" + k, () => new THREE.MeshStandardMaterial({ roughness: 0.75, map: paint(256, 448, (g) => {
    g.fillStyle = DOORS[k]; g.fillRect(0, 0, 256, 448);
    for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() > 0.5 ? `rgba(20,8,0,${rnd(0.05, 0.2)})` : `rgba(255,215,165,${rnd(0.03, 0.12)})`; g.fillRect(rnd(0, 256), rnd(0, 448), rnd(1, 2.4), rnd(10, 80)); }
    for (let x = 0; x <= 256; x += 32) { g.fillStyle = x === 128 ? "#120805" : "rgba(15,6,2,.75)"; g.fillRect(x - (x === 128 ? 3 : 1.5), 0, x === 128 ? 6 : 3, 448); g.fillStyle = "rgba(255,210,160,.25)"; g.fillRect(x + 3, 0, 1.5, 448); }
    for (const y of [70, 215, 375]) {                                // iron bands with studs
      g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(0, y + 4, 256, 20); g.fillStyle = "#3b332f"; g.fillRect(0, y, 256, 20); g.fillStyle = "#7d6f66"; g.fillRect(0, y, 256, 2);
      for (let x = 16; x < 256; x += 32) { const s = g.createRadialGradient(x - 2, y + 7, 0, x, y + 10, 8); s.addColorStop(0, "#f1c987"); s.addColorStop(0.6, "#8a6233"); s.addColorStop(1, "#2a1c12"); g.fillStyle = s; g.beginPath(); g.arc(x, y + 10, 7, 0, 7); g.fill(); }
    }
    for (const x of [104, 152]) { g.strokeStyle = "#d8a24a"; g.lineWidth = 5; g.beginPath(); g.arc(x, 275, 13, 0, 7); g.stroke(); g.fillStyle = "#8a6233"; g.beginPath(); g.arc(x, 261, 6, 0, 7); g.fill(); }
    const dark = g.createLinearGradient(0, 0, 0, 90); dark.addColorStop(0, "rgba(10,4,2,.6)"); dark.addColorStop(1, "rgba(10,4,2,0)"); g.fillStyle = dark; g.fillRect(0, 0, 256, 90);
  }) }));
  const zellige = () => material("tiles", () => new THREE.MeshStandardMaterial({ map: tile, normalMap: tileNormal, roughnessMap: rough.tile, aoMap: rough.tile, roughness: 1, metalness: 0.05 }));
  const ashlar = (c) => wall(c, true);
  const wall = (c, cut) => material((cut ? "s" : "w") + c, () => {
    const m = new THREE.MeshStandardMaterial({ color: c, map: cut ? block : plaster, normalMap: cut ? blockNormal : plasterNormal, roughnessMap: cut ? rough.block : rough.plaster, aoMap: cut ? rough.block : rough.plaster, roughness: 1 });
    m.onBeforeCompile = (s) => {                                   // damp, dirty feet of the walls: a gentle shade that costs nothing
      s.vertexShader = "varying float vHigh;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vHigh = position.y;");
      s.fragmentShader = "varying float vHigh;\n" + s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb *= mix(vec3(.62,.54,.48), vec3(1.), smoothstep(0., 1.5, vHigh));");
    };
    return m;
  });
  const TIMBER = { 0x6b4024: 0xd8b898, 0x4c2c18: 0xa88468, 0xa8713f: 0xffdcb4, 0x8a5a30: 0xf0cca4 };
  const flat = (c, r = 0.8) => material("f" + c, () => (TIMBER[c] ? new THREE.MeshStandardMaterial({ color: TIMBER[c], map: wood, normalMap: woodNormal, roughnessMap: rough.wood, aoMap: rough.wood, roughness: 1 }) : new THREE.MeshStandardMaterial({ color: c, roughness: r })));
  const cloth = (c) => material("c" + c, () => new THREE.MeshStandardMaterial({ color: c, map: weave, roughness: 0.95, side: THREE.DoubleSide }));
  const lamp = (c) => material("l" + c, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2.4 }));
  const rug = () => material("rug", () => new THREE.MeshStandardMaterial({ map: rugArt, roughness: 1 }));
  const frame = new THREE.Matrix4(), local = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
  function add(bucket, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    local.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one);
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(local).applyMatrix4(frame);
    bucket.parts.push(g);
  }
  function band(w, h, d, y) {                                      // a strip of glazed tiles all round a house
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round((Math.abs(n.getX(i)) > 0.5 ? d : w) / h) / 4, uv.getY(i) / 4);
    add(zellige(), g, 0, y, 0);
  }
  function box(bucket, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (Math.abs(n.getX(i)) > 0.5 ? d : w) / 5, uv.getY(i) * (Math.abs(n.getY(i)) > 0.5 ? d : h) / 5);
    add(bucket, g, x, y, z, ry, rx, rz);
  }
  function archShape(w, h, pointed = 0.35) {                      // a doorway with a pointed Eastern arch
    const s = new THREE.Shape(), r = w / 2;
    s.moveTo(-r, 0); s.lineTo(-r, h - r); s.quadraticCurveTo(-r, h - r * 0.1, 0, h + r * pointed); s.quadraticCurveTo(r, h - r * 0.1, r, h - r); s.lineTo(r, 0); s.closePath(); return s;
  }
  const fit = (g, w, h) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h); return g; };
  function arched(x, y, z, w, h, inner, sill = 0.13) {              // a carved stone frame that stands out, with the window or door set deep inside
    const ring = archShape(w + sill * 2, h + sill), hole = archShape(w, h); ring.holes.push(new THREE.Path(hole.getPoints(5).reverse()));
    const g = new THREE.ExtrudeGeometry(ring, { depth: 0.2, bevelEnabled: false, curveSegments: 5 }), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
    add(wall(0xf6ead0), g, x, y, z - 0.02);
    add(inner, fit(new THREE.ShapeGeometry(hole, 5), w, h + w * 0.18), x, y, z + 0.015);
  }
  const anyPane = () => pane(Math.floor(rnd(0, 5.99))), dark = () => flat(0x1c1210, 0.9);
  function dome(x, y, z, r, colour, base) {
    add(wall(base), new THREE.CylinderGeometry(r * 1.02, r * 1.02, r * 0.5, 16), x, y + r * 0.25, z);
    const pts = [[1, 0], [1.08, 0.3], [1.02, 0.6], [0.82, 0.9], [0.45, 1.15], [0.12, 1.32], [0, 1.5]].map(([a, b]) => new THREE.Vector2(a * r, b * r));
    add(flat(colour, 0.45), new THREE.LatheGeometry(pts, 18), x, y + r * 0.5, z);
    add(flat(0xf0c04a, 0.3), new THREE.ConeGeometry(r * 0.07, r * 0.6, 6), x, y + r * 2.2, z);
  }

  const WALLS = [0xf3d3a0, 0xe9b27a, 0xd98d5f, 0xf6e4c4, 0xcf9a68], CLOTH = [0xc8402f, 0xe58a2b, 0x2f7f86, 0xd9b13b, 0x8c3b6b], WOOD = 0x6b4024;
  // ---- shape grammar: content/grammar.py holds the rules, this carries them out ----
  const vines = [5, 17, 23].map((seed) => grow({ seed, trunk: 0.5, w: 1.0, h: 1.15, d: 0.06, points: 150, step: 0.16, leaf: 0.36, thick: 0.9, bloom: seed === 17 ? 0.22 : 0 }));
  plants.leaf.vertexColors = true;
  const turned = new THREE.Matrix4();
  const choose = (name) => { const rules = map.grammar[name]; let at = rnd(0, rules.reduce((n, r) => n + r[0], 0)); for (const [weight, result] of rules) if ((at -= weight) <= 0) return result; return rules[0][1]; };
  // terminal tiles: x is the middle of the tile, y its foot, z the wall
  const TILES = {
    blank() {},
    door(x, y, z) { arched(x, y + 0.05, z, 1.5, 2.4, door(Math.floor(rnd(0, 2.99))), 0.22); box(wall(0xb98a62), 2.0, 0.16, 0.5, x, y + 0.08, z + 0.2); },
    window(x, y, z) { arched(x, y + 1.05, z, 0.95, 1.35, anyPane()); box(wall(0xf6e4c4), 1.35, 0.12, 0.26, x, y + 1.0, z + 0.1); },
    narrow(x, y, z) { arched(x, y + 0.6, z, 0.6, 1.2, anyPane()); },
    slit(x, y, z) { arched(x, y + 1.7, z, 0.4, 0.8, pane(4 + (rnd() > 0.5 ? 1 : 0)), 0.1); },
    arch(x, y, z, w) { arched(x, y + 0.1, z, w * 0.72, 2.0, dark()); box(flat(WOOD), w * 0.72, 0.07, 0.07, x, y + 0.95, z + 0.1); for (let k = -2; k <= 2; k++) box(flat(WOOD), 0.05, 0.85, 0.05, x + k * w * 0.15, y + 0.5, z + 0.1); },
    shutter(x, y, z) { const c = pick([0x2f7f86, 0x9c4a2a, 0x3f6e3a]); arched(x, y + 0.55, z, 0.75, 1.25, anyPane()); for (const s of [-1, 1]) { box(flat(c), 0.38, 1.25, 0.05, x + s * 0.72, y + 1.15, z + 0.16, s * -0.3); for (let k = 0; k < 6; k++) box(flat(c), 0.3, 0.05, 0.09, x + s * 0.72, y + 0.7 + k * 0.18, z + 0.18, s * -0.3, 0.5); } },
    lattice(x, y, z) {                                             // mashrabiya: a closed wooden bay with a carved screen
      box(flat(WOOD), 1.7, 1.7, 0.6, x, y + 1.25, z + 0.3); { const g = new THREE.PlaneGeometry(1.44, 1.35), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, uv.getX(i) * 2); add(pane(5), g, x, y + 1.25, z + 0.61); } box(flat(0x4c2c18), 1.9, 0.12, 0.8, x, y + 2.15, z + 0.32); box(flat(0x4c2c18), 1.8, 0.14, 0.7, x, y + 0.36, z + 0.3);
      for (let i = 0; i < 7; i++) box(flat(0xa8713f), 0.045, 1.4, 0.03, x - 0.72 + i * 0.24, y + 1.25, z + 0.62); for (let i = 0; i < 6; i++) box(flat(0xa8713f), 1.5, 0.045, 0.03, x, y + 0.65 + i * 0.24, z + 0.63);
      for (const s of [-0.6, 0.6]) box(flat(WOOD), 0.12, 0.12, 0.75, x + s, y + 0.18, z + 0.28, 0, 0.5);
    },
    balcony(x, y, z) {
      arched(x, y + 0.12, z, 1.1, 2.0, pane(rnd() > 0.5 ? 1 : 3), 0.18); box(wall(0xe8cfa4), 2.7, 0.16, 1.1, x, y + 0.04, z + 0.55);
      box(flat(WOOD), 2.7, 0.08, 0.08, x, y + 1.0, z + 1.05); for (let i = 0; i < 12; i++) box(flat(WOOD), 0.05, 0.9, 0.05, x - 1.3 + i * 0.236, y + 0.55, z + 1.05); for (const s of [-1, 1]) { box(flat(WOOD), 0.07, 0.08, 1.0, x + s * 1.31, y + 1.0, z + 0.55); add(flat(WOOD), new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), x + s * 0.9, y - 0.35, z + 0.4, 0, 0.75); }
      if (rnd() > 0.45) box(rnd() > 0.5 ? cloth(pick(CLOTH)) : rug(), 0.9, 0.95, 0.03, x + rnd(-0.6, 0.6), y + 0.58, z + 1.11);
    },
    vine(x, y, z) { const v_ = pick(vines), clone = (g) => { const c = g.toNonIndexed(); return c; }; add(material("bark", () => plants.bark), clone(v_.bark), x, y, z + 0.05); add(material("leaves", () => plants.leaf), clone(v_.leaves), x, y, z + 0.04); },
  };
  function face(symbol, width, y, z) {                               // one wall: fill a row of tiles from left to right
    const { row } = choose(symbol), fixed = row.reduce((n, [t, w]) => n + (t[0] === "*" ? 0 : w), 0), stars = row.filter(([t]) => t[0] === "*"), free = (width - fixed) / (stars.length || 1);
    let x = -width / 2;
    if (free < 0) { const k = width / fixed; for (const [t, w] of row) { if (t[0] !== "*" && k > 0.75) TILES[t](x + w * k / 2, y, z, w * k); if (t[0] !== "*") x += w * k; } return; }
    for (const [t, w] of row) {
      if (t[0] !== "*") { TILES[t](x + w / 2, y, z, w); x += w; continue; }
      const n = Math.max(1, Math.floor(free / w)), each = free / n; for (let i = 0; i < n; i++, x += each) if (each >= w * 0.8) TILES[t.slice(1)](x + each / 2, y, z, each);
    }
  }
  const EXTRA = {
    foot({ w, d }, y, h) { box(ashlar(0xcfa27a), w + 0.18, 0.5, d + 0.18, 0, y + 0.25, 0); if (rnd() > 0.4) band(w + 0.08, 0.34, d + 0.08, y + h - 0.2); else box(wall(0xf6e4c4), w + 0.16, 0.18, d + 0.16, 0, y + h - 0.09, 0); for (const a of [-1, 1]) for (const b of [-1, 1]) for (let k = 0; k < 4; k++) box(ashlar(0xf0d4ae), k % 2 ? 0.5 : 0.75, 0.42, k % 2 ? 0.75 : 0.5, a * (w / 2 - (k % 2 ? 0.2 : 0.32)), y + 0.75 + k * 0.62, b * (d / 2 - (k % 2 ? 0.32 : 0.2))); },
    beams({ w, d }, y, h) { const n = Math.round(w / 1.4); for (let k = 0; k < n; k++) add(flat(WOOD), new THREE.CylinderGeometry(0.1, 0.1, 0.7, 6), -w / 2 + (k + 0.5) * w / n, y + h - 0.28, d / 2 + 0.28, 0, Math.PI / 2); },
    cornice({ w, d }, y, h) { box(wall(0xf6e4c4), w + 0.3, 0.2, d + 0.3, 0, y + h - 0.1, 0); box(wall(0xf6e4c4), w + 0.16, 0.14, d + 0.16, 0, y + 0.07, 0); },
    awning({ w, d }, y) { const shade = pick(CLOTH), aw = w * rnd(0.4, 0.6), ax = (w - aw) / 2 * rnd(-0.8, 0.8); box(cloth(shade), aw, 0.04, 1.7, ax, y + 2.92, d / 2 + 0.78, 0, 0.3); for (const s of [-1, 1]) add(flat(WOOD), new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), ax + s * aw * 0.47, y + 1.3, d / 2 + 1.55); },
    jars({ w, d }, y) { for (let k = 0; k < 3; k++) { const s = rnd(0.55, 1), jar = [[0.001, 0], [0.22, 0.05], [0.34, 0.35], [0.24, 0.62], [0.12, 0.7], [0.17, 0.82]].map(([a, b]) => new THREE.Vector2(a * s, b * s)); add(flat(pick([0xb4582e, 0x9a4526, 0x2f7f86]), 0.55), new THREE.LatheGeometry(jar, 10), -w / 2 + 0.5 + k * 0.5, y, d / 2 + 0.4 + rnd(-0.12, 0.2)); } },
  };
  const ROOFS = {
    parapet({ w, d, colour }, y) { const n = Math.round(w / 0.9); for (const s of [-1, 1]) { box(wall(colour), w, 0.4, 0.28, 0, y + 0.2, s * (d / 2 - 0.14)); box(wall(colour), 0.28, 0.4, d, s * (w / 2 - 0.14), y + 0.2, 0); } for (let k = 0; k < n; k++) box(wall(colour), 0.42, 0.42, 0.28, -w / 2 + (k + 0.5) * w / n, y + 0.6, d / 2 - 0.14); },
    dome(s, y) { ROOFS.parapet(s, y); const r = Math.min(s.w, s.d) * 0.3, c = pick([0x2f7f86, 0xc96a35, 0xf1e2c0, 0x2d5f9a]); dome(0, y, 0, r, c, s.colour); if (s.w > r * 5) for (const k of [-1, 1]) dome(k * s.w * 0.36, y, 0, r * 0.42, c, s.colour); },
    terrace(s, y) { ROOFS.parapet(s, y); const w = s.w * 0.55, d = s.d * 0.6, x = (s.w - w) * 0.3 * (rnd() > 0.5 ? 1 : -1); for (const a of [-1, 1]) for (const b of [-1, 1]) add(flat(WOOD), new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), x + a * w / 2, y + 1.1, b * d / 2); box(cloth(pick(CLOTH)), w + 0.4, 0.04, d + 0.4, x, y + 2.25, 0, 0, 0.1); for (let k = 0; k < 3; k++) box(cloth(pick(CLOTH)), 0.8, 0.22, 0.6, x - w * 0.3 + k * 0.9, y + 0.12, 0.2); },
  };
  function derive(name, scope) {
    let y = scope.y;
    for (const [storey, height, scale = 1] of choose(name).stack) {
      const s = { ...scope, w: scope.w * scale, d: scope.d * scale };
      if (scale < 1) s.colour = pick(WALLS);
      frame.copy(scope.frame);
      if (storey === "Roof") { ROOFS[choose("Roof")](last_, y); continue; }
      last_ = s;
      const rule = choose(storey); box(storey === "Shops" && rnd() > 0.35 ? ashlar(s.colour) : wall(s.colour), s.w, height, s.d, 0, y + height / 2, 0);
      for (const x of rule.extras) EXTRA[x](s, y, height);
      [[rule.front, s.w, s.d, 0], [rule.side, s.d, s.w, Math.PI / 2], [rule.side, s.d, s.w, -Math.PI / 2], [rule.side, s.w, s.d, Math.PI]].forEach(([symbol, width, deep, turn]) => { frame.copy(scope.frame).multiply(turned.makeRotationY(turn)); face(symbol, width, y, deep / 2 + 0.02); });
      frame.copy(scope.frame); y += height;
    }
  }
  let last_ = null;
  for (const [x, z, wide, deep, turn] of map.blocks) {
    frame.compose(v.set(x, 0, z), q.setFromEuler(e.set(0, turn, 0)), one);
    derive("House", { w: wide, d: deep, y: 0, x: 0, z: 0, frame: frame.clone(), colour: pick(WALLS) });
  }

  // ---- over the street: cloth, lanterns and bunting ----
  frame.identity();
  function sag(t, drop) { return -Math.sin(Math.PI * t) * drop; }
  for (const [z, half, y, colour, tilt] of [[-14, 12.6, 7.4, 0xc8402f, 1], [2, 12.8, 7.9, 0xe58a2b, -1], [16, 12.6, 7.5, 0x2f7f86, 1], [31, 12.8, 7.8, 0x8c3b6b, -1]]) {
    const g = new THREE.PlaneGeometry(half * 2, 1.7, 24, 2), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const t = p.getX(i) / (half * 2) + 0.5; p.setXYZ(i, p.getX(i), y + sag(t, 1.1) + p.getY(i) * 0.18, z + p.getY(i) + tilt * (t - 0.5) * 2.5); uv.setXY(i, uv.getX(i) * 7, uv.getY(i)); }
    g.computeVertexNormals(); add(cloth(colour), g);
  }
  const string = (ax, az, bx, bz, y, drop, each) => {
    const n = 18, pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new THREE.Vector3(ax + (bx - ax) * t, y + sag(t, drop), az + (bz - az) * t)); }
    add(flat(0x2a1a14), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 0.025, 4));
    for (let i = 1; i < n; i += 2) each(pts[i], i);
  };
  for (const [z, y] of [[-6, 6.6], [9, 6.4], [24, 6.7], [39, 6.3]]) string(-12.5, z - 2, 12.5, z + 2, y, 1.2, (p) => {
    add(lamp(0xff8a2a), new THREE.SphereGeometry(0.2, 8, 6), p.x, p.y - 0.32, p.z); lamps.push({ x: p.x, y: p.y - 0.32, z: p.z });
    add(flat(0x5a2a18), new THREE.ConeGeometry(0.19, 0.16, 8), p.x, p.y - 0.1, p.z);
  });
  for (const [z, y] of [[-10, 6.2], [20, 6.0]]) string(-12.5, z + 2, 12.5, z - 2, y, 0.9, (p, i) =>
    add(cloth(CLOTH[i % CLOTH.length]), new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.3, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(0, -0.65)])), p.x, p.y, p.z));

  // ---- market stalls, rugs ----
  for (const [x, z, turn, colour] of map.stalls) {
    frame.compose(v.set(x, 0, z), q.setFromEuler(e.set(0, turn, 0)), one);
    box(flat(WOOD), 2.6, 0.12, 1.2, 0, 0.95, 0); box(cloth(colour), 2.62, 0.75, 0.05, 0, 0.55, 0.62);
    for (const sx of [-1.3, 1.3]) for (const sz of [-0.55, 0.65]) add(flat(WOOD), new THREE.CylinderGeometry(0.07, 0.07, sz < 0 ? 2.9 : 2.4, 6), sx, sz < 0 ? 1.45 : 1.2, sz);
    box(cloth(colour), 3.1, 0.06, 1.9, 0, 2.66, 0.1, 0, 0.36);
    for (let bin = 0; bin < 3; bin++) {
      const goods = pick([0xe8502a, 0xf2b01e, 0x7cb342, 0x8e3b8a, 0xd8d0b0]);
      box(flat(0x8a5a30), 0.72, 0.2, 0.8, -0.85 + bin * 0.85, 1.1, 0.02);
      for (let k = 0; k < 14; k++) add(flat(goods, 0.5), new THREE.IcosahedronGeometry(0.11, 0), -0.85 + bin * 0.85 + rnd(-0.24, 0.24), 1.24 + rnd(0, 0.1), rnd(-0.26, 0.3));
    }
    for (let k = 0; k < 2; k++) add(flat(0xb4582e, 0.6), new THREE.CylinderGeometry(0.22, 0.3, 0.6, 10), -1.7 - k * 0.45, 0.3, 0.3 - k * 0.5);
  }
  frame.identity();
  for (const [x, z, ry] of [[-6, 6, 0.3], [6.5, 14, -0.2], [-7, -12, 1.5], [3, 27, 1.2], [-4, 36, -0.4], [8, -15, 0.2]]) { const g = new THREE.PlaneGeometry(2.4, 3.6); g.rotateX(-Math.PI / 2); add(rug(), g, x, 0.075, z, ry); }

  // ---- the great gate on the north road ----
  const stone = 0xeac590;
  for (const s of [-1, 1]) {
    box(ashlar(stone), 3.4, 9, 3, s * 8.2, 4.5, -23);
    box(wall(0xb98a62), 3.7, 0.8, 3.3, s * 8.2, 0.4, -23);
    box(wall(0xf6e4c4), 3.8, 0.35, 3.4, s * 8.2, 9.1, -23);
    dome(s * 8.2, 9.2, -23, 1.5, 0x2f7f86, stone);
    for (const face of [1, -1]) { frame.compose(v.set(s * 8.2, 0, -23), q.setFromEuler(e.set(0, face > 0 ? 0 : Math.PI, 0)), one); arched(0, 4.2, 1.53, 1.1, 2.4, pane(5), 0.2); }
    frame.identity();
  }
  const span = new THREE.Shape(), lobes = 7;                        // a scalloped arch, like a palace gate
  span.moveTo(-6.6, 3.6); span.lineTo(-6.6, 10.4); span.lineTo(6.6, 10.4); span.lineTo(6.6, 3.6);
  const at = (i) => { const a = Math.PI * i / lobes; return [Math.cos(a) * 6.3, 3.6 + Math.sin(a) * 5.4]; };
  for (let i = 0; i < lobes; i++) { const [x1, y1] = at(i + 1), [mx, my] = at(i + 0.5), out = 1.13; span.quadraticCurveTo(mx * out, 3.6 + (my - 3.6) * out, x1, y1); }
  span.lineTo(-6.6, 3.6);
  { const g = new THREE.ExtrudeGeometry(span, { depth: 1.6, bevelEnabled: false }), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 5, uv.getY(i) / 5); add(ashlar(stone), g, 0, 0, -23.8); }
  box(wall(0xf6e4c4), 13.6, 0.2, 2, 0, 10.6, -23); frame.makeTranslation(0, 0, -23); band(13.2, 0.55, 1.8, 10.2); frame.identity();
  for (let k = -5; k <= 5; k++) box(wall(stone), 0.6, 0.6, 1.8, k * 1.2, 11, -23);
  for (const s of [-1, 1]) box(cloth(0xc8402f), 1.2, 4, 0.06, s * 8.2, 6.2, -21.4);

  // ---- towers on the skyline ----
  for (const [x, z, h, r, c] of map.towers) {
    const g = new THREE.CylinderGeometry(r * 0.82, r, h, 14), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r * 1.2)), uv.getY(i) * h / 5);
    add(ashlar(0xf3d3a0), g, x, h / 2, z);
    for (const y of [h * 0.45, h * 0.98]) add(wall(0xf6e4c4), new THREE.CylinderGeometry(r * 1.18, r * 1.05, 0.5, 14), x, y, z);
    dome(x, h, z, r * 0.95, c, 0xf3d3a0);
  }

  const town = new THREE.Group();
  for (const { mat, parts } of buckets.values()) {
    for (const g of parts) if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => { g.clearGroups(); return g; })), mat);
    mesh.receiveShadow = true; mesh.castShadow = !mat.emissiveIntensity || mat.emissiveIntensity < 1.5;
    town.add(mesh);
  }
  town.userData = { lamps, cloths: [...buckets].filter(([k]) => k[0] === "c").map(([, b]) => b.mat) };
  return town;
}
