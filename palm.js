// Date palms: a leaning trunk ringed with old leaf scars, long feathered fronds that bend under their own
// weight, a skirt of dry ones below, and bunches of dates.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

let seed = 41;
const rnd = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function picture(w, h, draw, wrap) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function palmLooks() {
  const frond = picture(192, 512, (g, w, h) => {                    // leaflets on both sides of a stalk, long in the middle
    for (let i = 0; i < 62; i++) for (const s of [-1, 1]) {
      const t = i / 61, y = h - 26 - t * (h - 46), long = 92 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.87)), 0.55), lean = 0.35 + t * 0.55 + rnd(-0.06, 0.06), v = rnd(0.7, 1.15);
      g.save(); g.translate(w / 2, y); g.scale(s, 1); g.rotate(-lean);
      const f = g.createLinearGradient(0, 0, long, 0); f.addColorStop(0, `rgb(${84 * v},${116 * v},${46 * v})`); f.addColorStop(0.75, `rgb(${112 * v},${142 * v},${60 * v})`); f.addColorStop(1, `rgb(${166 * v},${150 * v},${78 * v})`);
      g.fillStyle = f; g.beginPath(); g.moveTo(0, -2.6); g.quadraticCurveTo(long * 0.4, -5.4, long, rnd(-2, 3)); g.quadraticCurveTo(long * 0.4, 3.8, 0, 2.6); g.fill(); g.restore();
    }
    g.fillStyle = "#a89a55"; g.beginPath(); g.moveTo(w / 2 - 5, h); g.lineTo(w / 2 - 1, 14); g.lineTo(w / 2 + 1, 14); g.lineTo(w / 2 + 5, h); g.fill();
  });
  const rings = picture(128, 128, (g) => {                          // cut leaf bases, one row above the other
    g.fillStyle = "#5b442f"; g.fillRect(0, 0, 128, 128);
    for (let row = 4; row >= 0; row--) for (let k = -1; k < 5; k++) {
      const x = k * 32 + (row % 2) * 16, y = row * 32 - 32, v = rnd(0.8, 1.15), f = g.createLinearGradient(0, y, 0, y + 42); f.addColorStop(0, `rgb(${186 * v},${150 * v},${110 * v})`); f.addColorStop(0.35, `rgb(${134 * v},${102 * v},${72 * v})`); f.addColorStop(1, `rgb(${74 * v},${54 * v},${38 * v})`);
      g.fillStyle = f; g.beginPath(); g.moveTo(x + 1, y + 42); g.lineTo(x + 4, y + 8); g.quadraticCurveTo(x + 16, y - 5, x + 28, y + 8); g.lineTo(x + 31, y + 42); g.fill();
      for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(40,24,14,${rnd(0.15, 0.4)})`; g.fillRect(x + rnd(4, 28), y + rnd(4, 14), 1, rnd(8, 24)); }
    }
  }, true);
  return { leaf: new THREE.MeshStandardMaterial({ map: frond, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.62, vertexColors: true }), trunk: new THREE.MeshStandardMaterial({ map: rings, bumpMap: rings, bumpScale: 3, roughness: 0.95 }), date: new THREE.MeshStandardMaterial({ color: 0xa8541c, roughness: 0.45 }) };
}

export function palm(look, tall = 5.4) {
  const lean = rnd(0, 6.28), bend = rnd(0.4, 0.95), curve = new THREE.CatmullRomCurve3([V(0, -0.3, 0), V(Math.cos(lean) * bend * 0.25, tall * 0.35, Math.sin(lean) * bend * 0.25), V(Math.cos(lean) * bend * 0.7, tall * 0.75, Math.sin(lean) * bend * 0.7), V(Math.cos(lean) * bend, tall, Math.sin(lean) * bend)]);
  const trunk = new THREE.TubeGeometry(curve, 14, 1, 9), p = trunk.attributes.position, uv = trunk.attributes.uv, c = V(0, 0, 0), v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { const t = uv.getX(i), r = 0.155 + 0.13 * Math.exp(-t * 9) + 0.05 * Math.max(0, t - 0.86) * 7; curve.getPointAt(Math.min(1, t), c); v.fromBufferAttribute(p, i).sub(c).multiplyScalar(r).add(c); p.setXYZ(i, v.x, v.y, v.z); uv.setXY(i, uv.getY(i) * 2, t * tall * 1.15); }
  const top = curve.getPointAt(1), leaves = [], m = new THREE.Matrix4(), e = new THREE.Euler();
  const frond = (turn, rise, droop, long, wide, tint) => {
    const g = new THREE.PlaneGeometry(1, 1, 2, 8), q = g.attributes.position, n = g.attributes.normal, col = new Float32Array(q.count * 3);
    for (let i = 0; i < q.count; i++) {
      const t = q.getY(i) + 0.5, side = q.getX(i) * 2, a = rise - droop * t, y = long * (Math.sin(rise) * t - droop * t * t * 0.5), out = long * (t * Math.cos(rise * 0.7) - 0.16 * droop * t * t);
      q.setXYZ(i, side * wide * 0.5, y - Math.abs(side) * wide * 0.17, out); n.setXYZ(i, side * 0.45, Math.cos(a), -Math.sin(a) * 0.6 + 0.25); const k = 0.72 + t * 0.4; col.set([tint[0] * k, tint[1] * k, tint[2] * k], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.applyMatrix4(m.makeRotationFromEuler(e.set(0, turn, 0)).setPosition(top.x, top.y - 0.02, top.z)); g.normalizeNormals(); leaves.push(g);
  };
  for (let i = 0; i < 9; i++) frond(i * 0.698 + rnd(-0.15, 0.15), rnd(0.25, 0.5), rnd(1.25, 1.6), rnd(2.1, 2.6), 0.8, [0.72, 0.95, 0.75]);
  for (let i = 0; i < 8; i++) frond(i * 0.785 + 0.35 + rnd(-0.15, 0.15), rnd(0.75, 1.05), rnd(1.2, 1.5), rnd(1.9, 2.4), 0.72, [0.8, 1.0, 0.75]);
  for (let i = 0; i < 4; i++) frond(i * 1.57 + rnd(-0.3, 0.3), rnd(1.2, 1.4), rnd(0.8, 1.1), rnd(1.4, 1.8), 0.5, [0.95, 1.15, 0.8]);
  for (let i = 0; i < 6; i++) frond(i * 1.05 + rnd(-0.3, 0.3), rnd(-0.5, -0.2), rnd(0.9, 1.3), rnd(1.1, 1.5), 0.55, [1.35, 0.85, 0.6]);     // dry ones
  const dates = []; for (let b = 0; b < 3; b++) { const a = b * 2.1 + lean, x = Math.cos(a) * 0.34, z = Math.sin(a) * 0.34; for (let k = 0; k < 16; k++) dates.push(new THREE.IcosahedronGeometry(0.045, 0).translate(top.x + x + rnd(-0.1, 0.1), top.y - 0.25 - k * 0.028, top.z + z + rnd(-0.1, 0.1))); }
  const out = new THREE.Group(); for (const [g, mat] of [[trunk, look.trunk], [mergeGeometries(leaves), look.leaf], [mergeGeometries(dates), look.date]]) { const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; out.add(mesh); }
  return out;
}
