// Everything that flashes: spell circles, shock waves, shards, light pillars, sword arcs and hit stars.
import * as THREE from "three";

export function createMagic(scene) {
  function paint(size, draw) { const c = document.createElement("canvas"); c.width = c.height = size; draw(c.getContext("2d"), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  const circleArt = paint(512, (g, s) => {                           // two rings, a star and invented letters
    const m = s / 2; g.translate(m, m); g.strokeStyle = g.fillStyle = "#fff"; g.shadowColor = "#fff"; g.shadowBlur = 12;
    const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); };
    ring(236, 7); ring(196, 3); ring(120, 4); ring(62, 3);
    for (const turn of [0, Math.PI / 6]) for (let k = 0; k < 2; k++) { g.lineWidth = 3.5; g.beginPath(); for (let i = 0; i < 3; i++) { const a = turn + k * Math.PI / 3 + i * 2.0944; g[i ? "lineTo" : "moveTo"](Math.cos(a) * 194, Math.sin(a) * 194); } g.closePath(); g.stroke(); }
    let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 28; i++) { g.save(); g.rotate(i / 28 * 6.2832); g.translate(0, -216); g.lineWidth = 4; g.beginPath(); for (let k = 0; k < 3; k++) { g.moveTo(rnd() * 22 - 11, rnd() * 24 - 12); g.lineTo(rnd() * 22 - 11, rnd() * 24 - 12); } g.stroke(); g.restore(); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; g.beginPath(); g.arc(Math.cos(a) * 158, Math.sin(a) * 158, 15, 0, 7); g.lineWidth = 3; g.stroke(); }
  });
  const waveArt = paint(256, (g, s) => { const f = g.createRadialGradient(s / 2, s / 2, s * 0.28, s / 2, s / 2, s / 2); f.addColorStop(0, "rgba(255,255,255,0)"); f.addColorStop(0.72, "rgba(255,255,255,.35)"); f.addColorStop(0.9, "#fff"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(0, 0, s, s); });
  const starArt = paint(128, (g, s) => {
    const m = s / 2, f = g.createRadialGradient(m, m, 0, m, m, m); f.addColorStop(0, "#fff"); f.addColorStop(0.18, "rgba(255,255,255,.75)"); f.addColorStop(0.45, "rgba(255,255,255,.14)"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(0, 0, s, s);
    g.fillStyle = "#fff"; for (let i = 0; i < 4; i++) { g.save(); g.translate(m, m); g.rotate(i * Math.PI / 4); g.beginPath(); g.moveTo(-m * (i % 2 ? 0.55 : 0.98), 0); g.lineTo(0, -3.5); g.lineTo(m * (i % 2 ? 0.55 : 0.98), 0); g.lineTo(0, 3.5); g.fill(); g.restore(); }
  });
  const slashArt = paint(256, (g, s) => {                            // a crescent, bright at its front
    for (let i = 0; i < 90; i++) { const a = -1.25 + 2.5 * i / 90, k = i / 90; g.strokeStyle = `rgba(255,255,255,${k * k})`; g.lineWidth = 3 + 34 * Math.sin(Math.PI * k) * 0.9; g.beginPath(); g.arc(s / 2, s / 2, s * 0.4 - g.lineWidth / 3, a, a + 0.045); g.stroke(); }
  });
  const glow = (map, color = 0xffffff) => new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  const flatPlane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const live = [], spare = {};
  // take a finished effect of the same kind back before making a new one
  function spawn(kind, make, life, tick) {
    const node = (spare[kind] ??= []).pop() || make();
    node.visible = true; if (!node.parent) scene.add(node);
    const e = { kind, node, life, age: 0, tick }; live.push(e); tick(node, 0); return node;
  }
  const plane = (map) => () => { const m = new THREE.Mesh(flatPlane, glow(map)); m.renderOrder = 3; return m; };
  function circle(x, z, r, color, life = 0.9) {
    spawn("circle", plane(circleArt), life, (m, k) => { m.position.set(x, 0.1, z); m.material.color.set(color).multiplyScalar(1.6); m.scale.setScalar(r * (0.55 + 0.45 * Math.min(1, k * 5))); m.rotation.y = k * 2.2; m.material.opacity = Math.min(1, k * 8) * (1 - k * k); });
  }
  function wave(x, z, r, color, life = 0.45, y = 0.14) {
    spawn("wave", plane(waveArt), life, (m, k) => { const e = 1 - (1 - k) ** 3; m.position.set(x, y, z); m.material.color.set(color).multiplyScalar(1.7); m.scale.setScalar(0.3 + r * 1.12 * e); m.material.opacity = 1 - k; });
  }
  function star(x, y, z, size, color, life = 0.16) {
    const turn = Math.random() * 3;
    spawn("star", () => new THREE.Sprite(new THREE.SpriteMaterial({ map: starArt, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })), life,
      (m, k) => { m.position.set(x, y, z); m.material.color.set(color).multiplyScalar(1.8); m.material.rotation = turn; m.scale.setScalar(size * (0.5 + k * 0.9)); m.material.opacity = 1 - k * k; });
  }
  function slash(x, z, yaw, size, color, combo) {
    const lean = [0.25, -0.3, 0][combo - 1] || 0, way = combo === 2 ? -1 : 1, life = combo === 3 ? 0.3 : 0.2;
    spawn("slash", () => { const g = new THREE.Group(), m = new THREE.Mesh(flatPlane, glow(slashArt)); g.add(m); return g; }, life, (g, k) => {
      const m = g.children[0]; g.position.set(x, combo === 3 ? 0.75 : 1.05, z); g.rotation.set(0, yaw, 0); m.rotation.set(lean, (0.9 - k * 1.8) * way, 0); m.scale.set(size, 1, size * way); m.material.color.set(color).lerp(new THREE.Color(0xffffff), 0.45).multiplyScalar(1.5); m.material.opacity = Math.min(1, (1 - k) * 1.6);
    });
  }
  function pillar(x, z, r, color, life = 0.9) {
    spawn("pillar", () => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { color: { value: new THREE.Color() }, k: { value: 0 } },
        vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
        fragmentShader: "varying vec2 u; uniform vec3 color; uniform float k; void main(){ float s = .55 + .45 * sin(u.x * 75. + k * 8.) * sin(u.x * 31. - k * 5.); gl_FragColor = vec4(color, pow(1. - u.y, 1.6) * s * (1. - k) * .8); }" }));
      return m;
    }, life, (m, k) => { m.position.set(x, 0.05, z); m.scale.set(r, 4.5 * Math.min(1, k * 4), r); m.material.uniforms.color.value.set(color).multiplyScalar(1.6); m.material.uniforms.k.value = k; });
  }
  const shardShape = { ice: new THREE.ConeGeometry(0.2, 1.5, 5).translate(0, 0.75, 0), rock: new THREE.DodecahedronGeometry(0.42, 0) };
  const shardLook = { ice: new THREE.MeshStandardMaterial({ color: 0x9adcff, emissive: 0x3a90ff, emissiveIntensity: 0.9, roughness: 0.15, transparent: true, opacity: 0.88 }), rock: new THREE.MeshStandardMaterial({ color: 0x9a5a34, roughness: 1 }) };
  function shards(x, z, r, type, count = 16) {                       // ice grows out of the ground, rocks jump up
    const seeds = Array.from({ length: count }, (_, i) => [i / count * 6.283 + Math.random() * 0.3, 0.55 + Math.random() * 0.45, 0.6 + Math.random() * 0.8]), d = new THREE.Object3D();
    spawn("shards" + type, () => { const m = new THREE.InstancedMesh(shardShape[type], shardLook[type], 22); m.frustumCulled = false; return m; }, type === "ice" ? 1.1 : 0.8, (m, k) => {
      m.count = Math.min(22, count); m.position.set(x, 0, z);
      seeds.slice(0, 22).forEach(([a, far, s], i) => {
        const up = type === "ice" ? Math.min(1, k * 7) * Math.min(1, (1 - k) * 4) : 1, h = type === "ice" ? 0 : Math.sin(Math.min(1, k * 1.15) * Math.PI) * 1.9 * s;
        d.position.set(Math.cos(a) * r * far, h - (type === "ice" ? 0.05 : 0.3 + k * 0.3), Math.sin(a) * r * far); d.rotation.set(Math.sin(a) * 0.45 + (type === "ice" ? 0 : k * 5), a, -Math.cos(a) * 0.45); d.scale.setScalar(Math.max(0.001, up * s)); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    });
  }
  return {
    circle, wave, star, slash, pillar, shards,
    update(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const e = live[i]; e.age += dt;
        if (e.age >= e.life) { e.node.visible = false; spare[e.kind].push(e.node); live.splice(i, 1); } else e.tick(e.node, e.age / e.life);
      }
    },
  };
}
