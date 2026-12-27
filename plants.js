// Turns the branches grown by the C++ core (core/grow.h, space colonization) into bark and leaves.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

let looks = null;
function materials() {
  if (looks) return looks;
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
  let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 15; i++) {                                 // a sprig: leaves on both sides of a stalk
    const t = i / 14, x = 64 + (i % 2 ? 1 : -1) * (6 + 20 * Math.sin(Math.PI * Math.min(1, t + 0.12))), y = 122 - t * 108, a = (i % 2 ? 1 : -1) * (1.15 - t * 0.7), l = 20 - t * 7;
    g.save(); g.translate(x, y); g.rotate(a); const f = g.createLinearGradient(-6, 0, 6, 0), v = 0.8 + rnd() * 0.35;
    f.addColorStop(0, `rgb(${70 * v},${112 * v},${36 * v})`); f.addColorStop(0.48, `rgb(${116 * v},${158 * v},${60 * v})`); f.addColorStop(0.52, `rgb(${84 * v},${126 * v},${40 * v})`); f.addColorStop(1, `rgb(${104 * v},${146 * v},${52 * v})`);
    g.fillStyle = f; g.beginPath(); g.moveTo(0, l); g.quadraticCurveTo(-11, 0, 0, -l); g.quadraticCurveTo(11, 0, 0, l); g.fill(); g.restore();
  }
  g.strokeStyle = "#5a4326"; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 126); g.lineTo(64, 20); g.stroke();
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  looks = { leaf: new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 }), bark: new THREE.MeshStandardMaterial({ color: 0x8a6e54, roughness: 1 }) };
  return looks;
}

export function grow(core, { seed, trunk = 2, w = 2.4, h = 1.6, d = w, points = 260, step = 0.3, leaf = 0.55, thick = 1, bloom = 0 }) {
  const count = core.grow_plant(seed, trunk * 100, w * 100, h * 100, d * 100, points, step * 100), n = new Float32Array(core.memory.buffer, core.plant_nodes(), count * 5).slice();
  let s = seed * 7919 + 1; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pos = [], nor = [], uvs = [], index = [], cards = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3(), other = new THREE.Vector3();
  const kids = new Uint8Array(count); for (let i = 1; i < count; i++) kids[n[i * 5 + 3]]++;
  for (let i = 1; i < count; i++) {
    const p = n[i * 5 + 3], ra = n[p * 5 + 4] * thick, rb = n[i * 5 + 4] * thick; a.fromArray(n, p * 5); b.fromArray(n, i * 5);
    if (rb < 0.012 * thick && kids[i] === 0) { /* a tip: only leaves */ } else {
      const k = ra > 0.07 ? 7 : ra > 0.03 ? 5 : 3, at = pos.length / 3; up.subVectors(b, a).normalize(); side.set(up.y, -up.x, 0.01).normalize(); other.crossVectors(up, side);
      for (const [q, r] of [[a, ra], [b, rb]]) for (let j = 0; j < k; j++) { const t = j / k * 6.2832; out.copy(side).multiplyScalar(Math.cos(t)).addScaledVector(other, Math.sin(t)); pos.push(q.x + out.x * r, q.y + out.y * r, q.z + out.z * r); nor.push(out.x, out.y, out.z); uvs.push(j / k * 2, q.y * 0.7); }
      for (let j = 0; j < k; j++) { const m = (j + 1) % k; index.push(at + j, at + m, at + k + j, at + m, at + k + m, at + k + j); }
    }
    if (n[i * 5 + 4] < 0.03 && (kids[i] === 0 || rnd() < 0.42)) cards.push([b.x, b.y, b.z]);
  }
  const bark = new THREE.BufferGeometry(); bark.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); bark.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); bark.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); bark.setIndex(index);
  const lp = [], ln = [], lu = [], lc = [], li = [], flat = d < 0.2, m = new THREE.Matrix4(), e = new THREE.Euler(), v = new THREE.Vector3(), mid = new THREE.Vector3(0, trunk + h * 0.7, 0), col = new THREE.Color();
  for (const [x, y, z] of cards) {
    const size = leaf * (0.7 + rnd() * 0.6), at = lp.length / 3; m.makeRotationFromEuler(flat ? e.set((rnd() - 0.5) * 0.9, (rnd() - 0.5) * 1.2, rnd() * 6.3) : e.set(rnd() * 6.3, rnd() * 6.3, rnd() * 6.3));
    out.set(x, y, z).sub(mid).normalize(); if (flat) out.set((rnd() - 0.5) * 0.7, 0.35, 1).normalize();       // round, soft shading: normals point out of the crown
    col.setHSL(0.21 + rnd() * 0.05, 0.5, 0.5 + rnd() * 0.2); if (bloom && rnd() < bloom) col.set(0xff5a9a);
    for (const [u, w_] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { v.set((u - 0.5) * size, w_ * size * 1.1, 0).applyMatrix4(m); lp.push(x + v.x, y + v.y, z + v.z + (flat ? 0.07 : 0)); ln.push(out.x, out.y, out.z); lu.push(u, w_); lc.push(col.r * 1.5, col.g * 1.5, col.b * 1.4); }
    li.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const leaves = new THREE.BufferGeometry(); for (const [k, list, size] of [["position", lp, 3], ["normal", ln, 3], ["uv", lu, 2], ["color", lc, 3]]) leaves.setAttribute(k, new THREE.Float32BufferAttribute(list, size)); leaves.setIndex(li);
  return { bark, leaves, count };
}

export function tree(core, options) {
  const { bark, leaves } = grow(core, options), look = materials(), g = new THREE.Group(); look.leaf.vertexColors = true;
  for (const [geo, mat] of [[bark, look.bark], [leaves, look.leaf]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  return g;
}
export const plantLooks = materials;
