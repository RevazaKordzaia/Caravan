// Desert plants modelled the way they grow: saguaros with real ribs and bent arms, barrel cacti, prickly pears.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function desertPlants() {
  let s = 77; const rnd = (a = 0, b = 1) => a + (b - a) * ((s = (s * 16807) % 2147483647) / 2147483647);
  // spines: pale stars on a cushion, one row on every rib
  const c = document.createElement("canvas"); c.width = 64; c.height = 128; const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 900; i++) { const v = 200 + rnd(0, 55); g.fillStyle = `rgba(${v},${v},${v - 20},.35)`; g.fillRect(rnd(0, 64), rnd(0, 128), rnd(0.5, 2), rnd(1, 5)); }
  for (const y of [16, 48, 80, 112]) { g.fillStyle = "#c9a878"; g.beginPath(); g.ellipse(32, y, 5, 3.4, 0, 0, 7); g.fill(); g.lineWidth = 1.5; for (let k = 0; k < 11; k++) { const a = rnd(0, 6.28), l = rnd(9, 19); g.strokeStyle = k % 3 ? "#fff8e0" : "#6a4a30"; g.beginPath(); g.moveTo(32, y); g.lineTo(32 + Math.cos(a) * l, y + Math.sin(a) * l * 0.8); g.stroke(); } }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const skin = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.62 });
  const petal = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  const V = (x, y, z) => new THREE.Vector3(x, y, z), col = new THREE.Color();
  // a ribbed body along a path; radius r(t) with a round top
  function stem(points, radius, ribs, rows, woody = 0) {
    const path = new THREE.CatmullRomCurve3(points), length = path.getLength(), n = ribs * 2, pos = [], uv = [], cs = [], idx = [], side = V(0, 0, 1), up = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), p = V(0, 0, 0);
    for (let i = 0; i <= rows; i++) {
      const e = i / rows, t = e < 0.72 ? e * 1.18 : 0.8496 + (1 - Math.pow(1 - (e - 0.72) / 0.28, 1.8)) * 0.1504;    // rows crowd together at the rounded tip
      path.getPoint(t, p); path.getTangent(t, up); a.crossVectors(side, up).normalize(); b.crossVectors(up, a).normalize();
      const left = (1 - t) * length, cap = left < radius ? Math.sqrt(Math.max(0, 1 - (1 - left / radius) ** 2)) : 1, r = radius * cap * (1 - 0.10 * Math.cos(t * 5)) * (t < 0.06 && woody ? 0.86 + t * 2.3 : 1);
      for (let k = 0; k <= n; k++) {
        const q = k / n * 6.2832, ridge = k % 2 === 0, rr = r * (ridge ? 1.07 : 0.80); pos.push(p.x + (a.x * Math.cos(q) + b.x * Math.sin(q)) * rr, p.y + (a.y * Math.cos(q) + b.y * Math.sin(q)) * rr, p.z + (a.z * Math.cos(q) + b.z * Math.sin(q)) * rr);
        uv.push(k / 2 + 0.5, t * length * 1.9);
        const old = woody ? Math.max(0, 1 - t * length / 0.9) : 0; col.setRGB(0.17, 0.27, 0.10).lerp(new THREE.Color(0.32, 0.42, 0.17), t).lerp(new THREE.Color(0.30, 0.24, 0.17), old * 0.75).multiplyScalar(ridge ? 1.25 : 0.42); cs.push(col.r, col.g, col.b);
      }
    }
    const w = n + 1; for (let i = 0; i < rows; i++) for (let k = 0; k < n; k++) { const q = i * w + k; idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute("color", new THREE.Float32BufferAttribute(cs, 3)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
  }
  function flower(x, y, z, size, hex) {                               // eight petals and a yellow heart
    const pos = [], cs = []; const h = new THREE.Color(hex), y2 = new THREE.Color(0xffc840);
    for (let i = 0; i < 8; i++) { const q = i * 0.785, q1 = q - 0.36, q2 = q + 0.36; pos.push(x, y, z, x + Math.cos(q1) * size * 0.7, y + size * 0.55, z + Math.sin(q1) * size * 0.7, x + Math.cos(q) * size, y + size * 0.8, z + Math.sin(q) * size); pos.push(x, y, z, x + Math.cos(q) * size, y + size * 0.8, z + Math.sin(q) * size, x + Math.cos(q2) * size * 0.7, y + size * 0.55, z + Math.sin(q2) * size * 0.7); for (let k = 0; k < 2; k++) cs.push(y2.r, y2.g, y2.b, h.r, h.g, h.b, h.r, h.g, h.b); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(cs, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); geo.computeVertexNormals(); return geo;
  }
  const bundle = (greens, blooms) => { const o = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(greens), skin); m.castShadow = m.receiveShadow = true; o.add(m); if (blooms.length) o.add(new THREE.Mesh(mergeGeometries(blooms), petal)); return o; };
  const out = [];
  for (const [tall, arms, r] of [[5.2, [[1.9, 0, 2.0, 0.95], [2.5, 2.7, 1.6, 0.8]], 0.33], [6.3, [[2.3, 0.4, 2.3, 1.0], [2.0, 2.5, 1.9, 0.9], [3.1, 4.4, 1.5, 0.8], [2.9, 5.6, 1.2, 0.75]], 0.38], [3.6, [], 0.30], [4.6, [[1.6, 3.4, 1.7, 0.85]], 0.31]]) {
    const green = [stem([V(0, -0.3, 0), V(rnd(-0.05, 0.05), tall * 0.4, 0.03), V(rnd(-0.09, 0.09), tall * 0.75, -0.04), V(rnd(-0.1, 0.1), tall, 0)], r, 15, 13, 1)], bloom = [];
    for (const [y, turn, up, far] of arms) { const x = Math.cos(turn), z = Math.sin(turn), ar = r * 0.62; green.push(stem([V(x * r * 0.4, y, z * r * 0.4), V(x * far * 0.55, y - 0.04, z * far * 0.55), V(x * far * 0.95, y + 0.24, z * far * 0.95), V(x * far * 1.04, y + 0.75, z * far * 1.04), V(x * far * 1.02, y + up, z * far * 1.02)], ar, 11, 13)); for (let k = 0; k < 3; k++) bloom.push(flower(x * far * 1.02 + rnd(-0.09, 0.09), y + up - 0.04, z * far * 1.02 + rnd(-0.09, 0.09), 0.11, 0xfff4e4)); }
    for (let k = 0; k < 5; k++) { const q = k * 1.26; bloom.push(flower(Math.cos(q) * r * 0.45, tall - 0.06, Math.sin(q) * r * 0.45, 0.13, 0xfff4e4)); }
    out.push(bundle(green, bloom));
  }
  // barrel cacti in a small family
  { const green = [], bloom = []; for (const [x, z, k] of [[0, 0, 1], [0.75, 0.3, 0.62], [-0.45, 0.62, 0.45]]) { const h = 0.95 * k; green.push(stem([V(x, -0.12, z), V(x, h * 0.4, z), V(x, h * 0.75, z), V(x, h, z)], 0.44 * k, 17, 9)); for (let i = 0; i < 6; i++) bloom.push(flower(x + Math.cos(i * 1.05) * 0.15 * k, h - 0.03, z + Math.sin(i * 1.05) * 0.15 * k, 0.10 * k + 0.02, i % 2 ? 0xff7a2a : 0xffb030)); } out.push(bundle(green, bloom)); }
  // prickly pear: flat pads growing out of pads
  { const green = [], bloom = [], e = new THREE.Euler();
    const pad = (x, y, z, turn, lean, size, left) => {
      const geo = new THREE.SphereGeometry(1, 14, 10).scale(0.36 * size, 0.5 * size, 0.09 * size).translate(0, 0.46 * size, 0), n = geo.attributes.position, cs = []; for (let i = 0; i < n.count; i++) { const t = n.getY(i) / size; col.setRGB(0.20 + t * 0.10, 0.31 + t * 0.12, 0.13 + t * 0.05); cs.push(col.r, col.g, col.b); } geo.setAttribute("color", new THREE.Float32BufferAttribute(cs, 3)); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, n.getX(i) * 5, n.getY(i) * 3.2);
      const m = new THREE.Matrix4().makeRotationFromEuler(e.set(0, turn, lean, "YXZ")).setPosition(x, y, z); green.push(geo.applyMatrix4(m));
      for (const q of left ? [-0.75, 0.05, 0.8] : [-0.6, -0.15, 0.3, 0.7]) { const p = V(Math.sin(q) * 0.33 * size, (0.46 + Math.cos(q) * 0.47) * size, 0).applyMatrix4(m); if (left && rnd() > 0.12) pad(p.x, p.y, p.z, turn + rnd(-0.8, 0.8), lean - q * 0.75, size * rnd(0.72, 0.86), left - 1); else if (!left) bloom.push(flower(p.x, p.y, p.z, 0.075, q > 0 ? 0xff3a6a : 0xffd23a)); }
    };
    pad(0, -0.1, 0, 0.3, 0.05, 1.25, 2); pad(0.3, -0.1, 0.35, 1.5, -0.35, 1.1, 2); pad(-0.35, -0.1, 0.2, 2.6, 0.4, 1.0, 1); out.push(bundle(green, bloom)); }
  return out;
}
