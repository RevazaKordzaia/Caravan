// The 3D world: Blender models, lights, cameras and movement. It only shows what the C++ core decided.
import * as THREE from "three";
import { createFX, EFFECTS, SUN } from "./fx.js";
import { buildTown } from "./town.js";
import { cascade } from "./falls.js";
import { palm, palmLooks } from "./palm.js";
import { createMagic } from "./magic.js";
import { createPond, koiSchool, pondShader } from "./water.js";
import { desertPlants } from "./cactus.js";
import { grow, tree, plantLooks } from "./plants.js";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const damp = (dt, k) => 1 - Math.exp(-k * dt);
export const roadX = () => 0;

export async function createWorld(canvas, models, textures, map, core) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;                 // the plain depth picture, read by our own PCSS below
  // PCSS: first look how far away the thing that casts the shadow is, then blur by that distance: sharp at the foot, soft far away
  THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/float depth = textureLod\( shadowMap, shadowCoord\.xy, 0\.0 \)\.r;[\s\S]*?shadow = step\( shadowCoord\.z, depth \);\s*#endif/, `
      float turn_ = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, near_ = 0., found = 0.;
      if (shadowRadius > 2.) {
        for (int i = 0; i < 6; i++) { float a = float(i) * 2.4 + turn_, r = sqrt((float(i) + .5) / 6.) * .016; float z = textureLod(shadowMap, shadowCoord.xy + vec2(cos(a), sin(a)) * r, 0.).r; if (z < shadowCoord.z) { near_ += z; found += 1.; } }
        if (found > .5) {
          float wide = clamp((shadowCoord.z - near_ / found) * .16, .0006, .014), lit = 0.;
          for (int i = 0; i < 10; i++) { float a = float(i) * 2.4 + turn_, r = sqrt((float(i) + .5) / 10.) * wide; lit += step(shadowCoord.z, textureLod(shadowMap, shadowCoord.xy + vec2(cos(a), sin(a)) * r, 0.).r + r * .02); }
          shadow = lit * .1;
        }
      } else { float lit = 0.; for (int i = 0; i < 4; i++) { float a = float(i) * 1.5708 + turn_; lit += step(shadowCoord.z, textureLod(shadowMap, shadowCoord.xy + vec2(cos(a), sin(a)) * .0009, 0.).r); } shadow = lit * .25; }`);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.12, 700);
  camera.layers.enable(1);                                       // layer 1: small plants, which the water does not mirror
  scene.fog = new THREE.FogExp2(0xc4863e, 0.0046);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), library = {}, rigs = {};
  await Promise.all(Object.entries(models).map(async ([name, data]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const gltf = await loader.parseAsync(bytes.buffer, "");
    if (/^(h_|Imp|Puglin|Wolf|Golem|Troll|Defender|Monk|Priest|anims)/.test(name)) { rigs[name] = gltf; return; }
    if (name === "world") {                                      // the town, castle and country pieces
      gltf.scene.updateMatrixWorld(true);
      for (const piece of [...gltf.scene.children]) {
        piece.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = o.receiveShadow = true;
          const m = o.material; if (m.userData.done) return; m.userData.done = true;       // pieces share materials: change each one once
          if (!m.map && m.color.r + m.color.g + m.color.b > 2.6) m.color.setRGB(0.42, 0.31, 0.2);            // parts that came without any colour
          m.metalness = 0; m.roughness = 0.95; m.side = THREE.DoubleSide;
          if (m.map) { m.color.setRGB(1.45, 1.32, 1.18); if (/tent|camp|pavilion/.test(piece.name)) m.color.setRGB(0.78, 0.68, 0.55); m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 0.05; }
          else { m.color.multiplyScalar(1.5); m.emissive.copy(m.color); m.emissiveIntensity = 0.04; }
        });
        if (piece.name === "throne") piece.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.set(0x9a6c1c); o.material.emissive.set(0x3a2400); o.material.emissiveMap = null; o.material.emissiveIntensity = 1; o.material.metalness = 0.6; o.material.roughness = 0.4; } });
        const holder = new THREE.Group(); holder.add(piece); library[piece.name] = holder;
      }
      return;
    }
    if (name === "bazaar" || name === "pack3") {                                     // Fantasy props, savanna pack, weapon sets
      gltf.scene.updateMatrixWorld(true);
      for (const piece of [...gltf.scene.children]) {
        const leafy = /baobab|acacia|umbrella|reeds|thornbush/.test(piece.name), blade = piece.name.startsWith("w_"), old = piece.name.startsWith("rts_");
        piece.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = o.receiveShadow = true;
          const m = o.material = o.material.clone();
          m.side = THREE.DoubleSide;
          if (blade) { m.emissive.copy(m.color); m.emissiveIntensity = 0.18; return; }
          m.metalness = 0; m.roughness = 0.92;
          if (leafy) { m.alphaTest = 0.4; m.transparent = false; m.depthWrite = true; m.color.setRGB(1.9, 1.75, 1.2); }
          else if (old) { m.color.set(0xe2b888); }
          else if (/^big_rock|^pil_|watch|barrow|table_round/.test(piece.name)) m.color.multiplyScalar(1.05);
          else if (/^hall|church/.test(piece.name)) m.color.setRGB(1.75, 1.45, 1.15);
          else if (piece.name === "storagetent") m.color.multiplyScalar(0.55);
          else if (piece.name === "torch") { m.map = null; m.color.set(0x3a2c26); m.metalness = 0.5; m.roughness = 0.55; }
          else if (piece.name === "gate_stone") m.color.setRGB(2.6, 2.3, 2.1);
          else if (/rock/.test(piece.name)) m.color.setRGB(1.7, 1.15, 0.85);
          else if (/bridge/.test(piece.name)) m.color.setRGB(2.1, 1.7, 1.3);
          else if (piece.name === "mage_statue") { m.map = null; m.color.set(0xb09478); }
          else if (/^tent/.test(piece.name)) { if (/cloth/i.test(m.map?.name || "") || (!m.map && m.color.r + m.color.g + m.color.b > 1.5) || /cloth|Plane/i.test(m.name)) m.color.set(piece.name === "tent_arms" ? 0xb0402c : 0xc88a3a); else m.color.multiplyScalar(0.7); }
          else m.color.setRGB(1.35, 1.25, 1.15);
        });
        const holder = new THREE.Group(); holder.add(piece); library[piece.name] = holder;
      }
      return;
    }
    if (name === "kit" || name === "props" || name === "deco") {                       // many small pieces in one file
      gltf.scene.updateMatrixWorld(true);
      for (const piece of [...gltf.scene.children]) {
        piece.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = o.receiveShadow = true;
          const m = o.material;
          m.metalness = 0; m.roughness = 0.95;
          if (/Leaves|Grass/i.test(m.name)) { m.alphaTest = 0.45; m.transparent = false; m.depthWrite = true; m.side = THREE.DoubleSide; m.color.set(/Grass/.test(m.name) ? 0xf0c070 : 0xd09a60); }
          else if (/Rocks/.test(m.name)) m.color.set(0xe0a888);
        });
        const holder = new THREE.Group(); holder.add(piece); library[piece.name] = holder;
      }
      return;
    }
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = !name.startsWith("ridge");
      if (name.startsWith("ridge")) o.material.fog = false;
      o.material.emissiveIntensity = Math.min(o.material.emissiveIntensity * 0.3, 1.8);
      o.material.metalness = Math.min(o.material.metalness, 0.6);   // no environment map to reflect
    });
    library[name] = gltf.scene;
  }));

  const wild = new THREE.Group(), span = map.bridge, DECK = 0.95, RAMP = 3.2;
  const ground = (x, z) => (wild.visible && Math.abs(z - span.z) < span.half + 0.2 && x > span.x0 - RAMP && x < span.x1 + RAMP ? DECK * Math.min(1, (x - span.x0 + RAMP) / RAMP, (span.x1 + RAMP - x) / RAMP) : 0);
  // ---------- people and monsters with skeletons ----------
  const maps = {};
  await Promise.all(Object.entries(textures || {}).map(async ([name, data]) => {
    const t = await new THREE.TextureLoader().loadAsync("data:image/jpeg;base64," + data);
    if (name.startsWith("g_")) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (!/_[nr]$/.test(name)) t.colorSpace = THREE.SRGBColorSpace; maps[name] = t; return; }
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; maps[name] = t;
  }));
  const clips = {};
  for (const file of ["anims1", "anims2", "anims3", "anims4"]) for (const c of rigs[file].animations) clips[c.name] = c;
  const sourceHip = rigs.anims1.scene.getObjectByName("pelvis").position.length();
  // the clips come from one mannequin: keep the rotations, and scale the hip height to each body
  function fitted(model) {
    const k = model.getObjectByName("pelvis").position.length() / sourceHip, out = {};
    for (const [name, clip] of Object.entries(clips)) {
      const tracks = [];
      for (const t of clip.tracks) {
        if (t.name.endsWith(".quaternion")) tracks.push(t);
        else if (t.name === "pelvis.position") { const c = t.clone(); for (let i = 0; i < c.values.length; i++) c.values[i] *= k; tracks.push(c); }
      }
      out[name] = new THREE.AnimationClip(name, clip.duration, tracks);
    }
    return out;
  }
  const HAIR = { gio: 0x8a5030, nino: 0x6a3418, tekla: 0xffc860, luka: 0xf0f0ff, sandro: 0xd04818, keti: 0x302038 };
  const CLOTH = { gio: 0x86b4ff, nino: 0x8ed476, tekla: 0xf4fff8, luka: 0xb894ff, sandro: 0xff806a, keti: 0xb066a0 };
  const stick = (color, length, radius = 0.028) => new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  const bow = () => { const g = new THREE.Group(); const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.028, 8, 28, Math.PI * 0.8), new THREE.MeshStandardMaterial({ color: 0x8a5a2a })); arc.rotation.z = -Math.PI * 0.4; arc.position.x = -0.42; const string = stick(0xf0e8d0, 1.04, 0.005); string.position.x = -0.25; g.add(arc, string); return g; };
  const staff = (color) => () => { const g = new THREE.Group(); const shaft = stick(0x6a4426, 1.5); const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6 })); gem.position.y = 0.82; shaft.position.y = 0.0; g.add(shaft, gem); return g; };
  const prop = (name, size = 1) => () => { const g = library[`prop_${name}`].clone(true); g.scale.setScalar(size); return g; };
  const HELD = {     // what each hero carries: [hand, maker]
    gio: [["r", prop("Sword_Bronze", 0.95)], ["l", prop("Shield_Wooden", 1.1)]],
    nino: [["l", bow]], tekla: [["r", staff(0x6affc8)]], luka: [["r", staff(0x7aa0ff)]],
    sandro: [["r", prop("Axe_Bronze", 1.35)]], keti: [["r", prop("Sword_Bronze", 0.55)], ["l", prop("Sword_Bronze", 0.55)]],
  };
  const arms = (name, size = 1) => () => { const g = library[`w_${name}`].clone(true); g.scale.setScalar(size); return g; };
  // what is seen in the hand for the weapon in the bag: [melee, archer, caster]
  function weaponFor(hero, id) {
    const it = world.items?.[id];
    if (!it) return null;
    if (hero === "nino") return it.rarity > 1 ? arms("Crossbow", 1.05) : arms("ElvenBow", 1);
    if (hero === "tekla" || hero === "luka") return it.model === "GreatSceptre" ? arms("GreatSceptre", 1.2) : it.rarity > 1 ? arms("GreatSceptre", 1.35) : arms("ElvenStaff", 0.95);
    return arms(it.model || (it.name === "Iron blade" ? "Longsword" : it.name === "Rune staff" ? "WitchSword" : "Hammer"), hero === "keti" ? 0.7 : 1);
  }
  const RIGS = { Golem: { tall: 3.0, idle: "Idle", run: "Walk", attack: ["Attack1", "Attack2"], die: "Death" }, Troll: { tall: 2.7, idle: "ArmatureAction", run: "ArmatureAction", attack: [], die: null },
    Defender: { tall: 2.15, idle: "Walk", run: "Walk", attack: ["Swing1", "Swing2"], die: "Death", still: true } };
  const ATTACK = { gio: ["Sword_Regular_A", "Sword_Regular_B", "Sword_Regular_C"], nino: "Spell_Simple_Shoot", tekla: "Spell_Simple_Shoot", luka: "Spell_Simple_Shoot", sandro: ["Sword_Regular_B", "Sword_Regular_A", "Sword_Attack"], keti: ["Sword_Regular_A", "Punch_Jab", "Sword_Regular_C"],
    Imp: "Zombie_Scratch", Puglin: "Punch_Cross" };

  // ---------- sky and sun ----------
  const skyUniforms = { curse: { value: 0 }, night: { value: 0 } };
  const NOISE = `float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }`;
  Object.assign(skyUniforms, { sun: { value: SUN }, time: { value: 0 } });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
    vertexShader: "varying vec3 p; void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 p; uniform float curse, night, time; uniform vec3 sun; ${NOISE}
      void main(){
        vec3 d = normalize(p); float h = max(d.y, 0.), s = max(dot(d, sun), 0.), side = max(dot(normalize(d.xz), normalize(sun.xz)), 0.);
        // air: blue above, dusty gold at the horizon, warmest under the sun
        vec3 c = mix(vec3(.80,.60,.44), vec3(1.15,.72,.36), side * side);
        c = mix(c, vec3(.44,.50,.62), smoothstep(.0, .20, h)); c = mix(c, vec3(.15,.27,.50), smoothstep(.12, .5, h)); c = mix(c, vec3(.07,.13,.29), smoothstep(.55, 1., h));
        c += vec3(1.,.62,.28) * (pow(s, 8.) * .22 + pow(s, 90.) * .7);
        // clouds on a flat layer, brighter on the side that faces the sun
        if (h > .015) {
          vec2 q = d.xz / (h + .13) * vec2(1.15, 1.7) + vec2(time * .006, 0.); float a = fb(q), b = fb(q + normalize(sun.xz) * .28);
          float cover = smoothstep(.55, .80, a) * smoothstep(.015, .14, h), lit = clamp(.55 + (a - b) * 3.2, 0., 1.);
          vec3 cloud = mix(vec3(.42,.36,.42), vec3(1.35,1.02,.76), lit) + vec3(1.2,.7,.35) * pow(s, 10.) * .6;
          c = mix(c, cloud, cover * .82);
          float thin = smoothstep(.45, .9, fb(d.xz / (h + .25) * vec2(.7, 5.) + 9.)) * .28 * smoothstep(.1, .4, h); c = mix(c, vec3(1.05,.86,.74), thin);
        }
        c += vec3(26.,17.,8.) * smoothstep(.99955, .9998, dot(d, sun));
        c = mix(c, c * vec3(1.05,.42,.40), curse);
        vec2 cell = floor(d.xz / (h + .3) * 140.);
        c = mix(c, vec3(.012,.02,.07) + step(.994, hs(cell)) * smoothstep(.02, .2, h) * .9, night);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);
  // mountains far away: rock in the sun, more and more air in front of them
  const horizon = new THREE.Group();
  [["ridge_far", -330, 2.6, 0.80], ["ridge_mid", -235, 2.2, 0.62], ["ridge_near", -160, 1.8, 0.44]].forEach(([name, z, k, air]) => {
    const r = library[name].clone();
    r.traverse((o) => { if (o.isMesh) o.material = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { sun: skyUniforms.sun, night: skyUniforms.night, curse: skyUniforms.curse, air: { value: air } },
      vertexShader: "varying vec3 n, w; void main(){ n = normalize(mat3(modelMatrix) * normal); vec4 q = modelMatrix * vec4(position,1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }",
      fragmentShader: `varying vec3 n, w; uniform vec3 sun; uniform float night, curse, air; ${NOISE}
        void main(){ float band = ns(vec2(w.y * .55, w.x * .02)) * .5 + ns(w.xy * .35) * .5; vec3 rock = mix(vec3(.30,.17,.12), vec3(.46,.30,.21), band);
          vec3 c = rock * (vec3(.42,.40,.50) + vec3(1.7,1.15,.72) * max(dot(normalize(n), sun), 0.));
          c = mix(c, vec3(.70,.54,.43), clamp(air + .35 * (1. - smoothstep(0., 26., w.y)), 0., 1.)); c = mix(c, c * vec3(.9,.45,.45), curse); c = mix(c, vec3(.02,.028,.06), night);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }); });
    r.position.set(0, -1, z); r.scale.setScalar(k); horizon.add(r);
  });
  scene.add(horizon);

  const hemi = new THREE.HemisphereLight(0xa9bfe0, 0x8a5c3c, 1.3);
  const sun = new THREE.DirectionalLight(0xffcb90, 5), rim = new THREE.DirectionalLight(0x9fb0ff, 0.55);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -23, right: 23, top: 23, bottom: -23, far: 90 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035;
  scene.add(hemi, sun, sun.target, rim, rim.target);
  const sideways = V(0, 1, 0).cross(SUN).normalize(), upward = SUN.clone().cross(sideways).normalize();

  // ---------- ground, road, scenery ----------
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // the ground is painted here once: sand with grain, cracks and pebbles, and a worn stone road
  function painted(size, base, marks) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d");
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    marks(g, size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }
  const blot = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, r, r * (0.5 + random() * 0.5), random() * 3, 0, 7); g.fill(); };
  const tiled = (name, rx, ry) => { const t = maps[name].clone(); t.repeat.set(rx, ry); return t; };        // pictures from assets/textures.py
  const paved_ = (name, rx, ry, more = {}) => { const m = new THREE.MeshStandardMaterial({ map: tiled(name, rx, ry), roughness: 0.95, ...more }); fx.given(m, tiled(name + "_n", rx, ry)); return m; };
  function floor(width, texture, y, rx, ry) {
    // vertex colours from noise hide the repeating tile
    const geo = new THREE.PlaneGeometry(width, 520, 168, 208), p = geo.attributes.position, colors = [];
    const dark = new THREE.Color(0.52, 0.44, 0.42), mid = new THREE.Color(0.86, 0.84, 0.82), pale = new THREE.Color(1.2, 1.24, 1.2), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = -p.getY(i) - 160, n = patchNoise(x, z) * 3.6 + fineNoise(x, z) * 1.3;
      c.copy(mid).lerp(n > 0 ? pale : dark, Math.min(1, Math.abs(n)));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, paved_(texture, rx, ry, { vertexColors: true }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, y, -160); mesh.receiveShadow = true;
    scene.add(mesh); return mesh;
  }
  // Procedural noise comes from the C++ core (core/noise.h). field() samples a whole rectangle once
  // and returns a function that reads any point of it, smoothly.
  function field(kind, seed, x0, z0, x1, z1, step, size, octaves) {
    const cols = Math.ceil((x1 - x0) / step) + 1, rows = Math.ceil((z1 - z0) / step) + 1;
    const at = core.noise_field(kind, seed, Math.round(x0 * 100), Math.round(z0 * 100), Math.round(step * 100), cols, rows, Math.round(size * 100), octaves);
    const data = new Float32Array(core.memory.buffer, at, cols * rows).slice();
    return (x, z) => {
      const u = Math.min(cols - 1.001, Math.max(0, (x - x0) / step)), v = Math.min(rows - 1.001, Math.max(0, (z - z0) / step));
      const c = u | 0, r = v | 0, a = u - c, b = v - r, i = r * cols + c;
      return (data[i] * (1 - a) + data[i + 1] * a) * (1 - b) + (data[i + cols] * (1 - a) + data[i + cols + 1] * a) * b;
    };
  }
  const patchNoise = field(0, 101, -210, -420, 210, 100, 2.5, 46, 4);   // wide areas of pale and dark sand
  const fineNoise = field(0, 202, -210, -420, 210, 100, 2.5, 11, 3);    // small spots, and where grass clumps
  const duneNoise = field(1, 303, -240, -420, 240, 100, 2.5, 40, 4);    // ridges of the dunes
  // ---------- the composer is made early: the effects add their pass to it ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.30, 0.45, 1.25));
  composer.addPass(new OutputPass());
  for (let i = 0; i < map.solids.length; i++) core.def_solid(i, ...map.solids[i].map((v) => Math.round(v * 100)));
  const fx = createFX({ renderer, scene, camera, composer, core, sun, hemi, map });
  const wholeFloor = floor(420, "g_sand", 0, 64, 78);
  wholeFloor.material.onBeforeCompile = (s) => {                   // the ground is open where the pond is dug
    s.vertexShader = "varying vec2 vHole;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vHole = (modelMatrix * vec4(position, 1.)).xz;");
    s.fragmentShader = `varying vec2 vHole; ${pondShader(map.pools)}\n` + s.fragmentShader.replace("#include <map_fragment>", "if (pond(vHole) > -.25) discard;\n#include <map_fragment>");
  };

  // sand dunes: long wind-shaped waves beside the road, with a soft slope on one side and a sharp crest
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  let flatTo = 9.5;
  const corridor = new THREE.Group(), patches = [], chests = [], gateLights = [], schools = [], boulders = new Set(), blown_ = { value: 0 };
  let pondLife = null, shafts = null, lampTime = 0;
  const lampGlow = [];
  function lanternLight(me, time) {
    const lit = fx.on.lamps, dark = skyUniforms.night.value; shafts.visible = fx.on.rays;
    for (const m of lampGlow) { m.visible = lit; m.material.opacity = 0.13 + dark * 0.5; }
    if (!lit) { for (const l of near2) l.intensity = 0; return; }
    if (time - lampTime > 0.4 || time < lampTime) { lampTime = time; const by = lamps.map((p) => [Math.hypot(p.x - me.x, p.z - me.z), p]).sort((a, b) => a[0] - b[0]); near2.forEach((l, i) => { l.home = by[i * 2][0] < 16 ? by[i * 2][1] : null; if (l.home) l.position.set(l.home.x, l.home.y - 1.6, l.home.z); }); }
    near2.forEach((l, i) => { l.intensity = l.home ? (9 + dark * 26) * (0.93 + Math.sin(time * 9 + i * 4) * 0.07) : 0; });
  }
  // leaves tremble in the same wind as the grass
  const sway = (m) => { const before = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.uniforms.blow = blown_; s.vertexShader = "uniform float blow;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed.xz += vec2(sin(blow * 1.7 + position.y * 1.3 + position.x), cos(blow * 1.3 + position.z * 1.7)) * .035 * smoothstep(.5, 3., position.y) + vec2(sin(blow * 6. + position.x * 9.), 0.) * .012;"); }; };
  let blow = null;                                              // wind clock of the grass
  scene.add(corridor, wild); wild.visible = false;
  function duneHeight(x, z) {
    const ridge = Math.max(0, duneNoise(x, z) - 0.4) * 3.2;                    // warped ridged noise: flowing crests
    const rise = smooth(flatTo, flatTo + 10, Math.abs(x));                      // flat where you walk and fight
    return rise * (0.3 + ridge * ridge * 4.2 + ridge * 2.2 + smooth(30, 80, Math.abs(x)) * 2.0 + Math.max(0, patchNoise(x, z)) * 3);
  }
  // The open country lies in a sea of real dunes: a long windward slope that faces the sun, a knife edge,
  // and a short steep side in shadow. desert() is the height outside the playing field.
  const WX = SUN.x / Math.hypot(SUN.x, SUN.z), WZ = SUN.z / Math.hypot(SUN.x, SUN.z);
  const wave = (v) => { const f = v - Math.floor(v); return f < 0.74 ? Math.pow(f / 0.74, 1.45) : 1 - Math.pow((f - 0.74) / 0.26, 0.85); };
  const outside = (x, z) => Math.max(0, Math.abs(x) - 95, z - 60);
  function desert(x, z) {
    const out = outside(x, z);
    if (out <= 0) return 0;
    const u = -(x * WX + z * WZ), across = x * WZ - z * WX, a = patchNoise(x, z), b = patchNoise(x * 0.6 + 40, z * 0.6 - 90);
    const big = wave((u + a * 30 + Math.sin(across * 0.035) * 9) / 41), small = wave((u + a * 12 + b * 16 + Math.sin(across * 0.09 + 1) * 3) / 15.5 + 0.3);
    return smooth(0, 16, out) * (0.4 + big * (5.2 + b * 7 + Math.min(6, out * 0.075)) + small * (1.0 + a) * (1.2 - big * 0.7));
  }
  const duneMaterial = paved_("g_dune", 1, 1, { vertexColors: true });
  {
    const STEP = 1.5, bake = (x0, x1, z0, z1) => {
      const cols = Math.round((x1 - x0) / STEP) + 1, rows = Math.round((z1 - z0) / STEP) + 1, height = new Float32Array(cols * rows), pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), col = new Float32Array(cols * rows * 3), index = [];
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
        const x = x0 + c * STEP, z = z0 + r * STEP; height[i] = desert(x, z);
        pos.set([x, height[i] - 0.05, z], i * 3); uv.set([(x * WZ - z * WX) / 6.5, (x * WX + z * WZ) / 6.5], i * 2);
        if (c && r) index.push(i - cols - 1, i - 1, i - cols, i - cols, i - 1, i);
      }
      const slope = SUN.y / Math.hypot(SUN.x, SUN.z);
      for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {       // shadows of the crests, worked out once
        let light = 1;
        for (let k = 2; k <= 22; k += 1.6) { const cc = Math.round(c + WX * k), rr = Math.round(r + WZ * k); if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) break; light = Math.min(light, 1 - (height[rr * cols + cc] - height[i] - slope * k * STEP) * 1.4); }
        const deep = Math.min(1, height[i] / 7), s = 0.42 + 0.58 * Math.max(0, light), p = 0.86 + 0.2 * deep + patchNoise(pos[i * 3], pos[i * 3 + 2]) * 0.22;
        col.set([p * s, p * (0.96 * s + 0.0), p * (0.86 * s + 0.10)], i * 3);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
      wild.add(new THREE.Mesh(g, duneMaterial));
    };
    bake(93.5, 203, -300, 156); bake(-203, -93.5, -300, 156); bake(-93.5, 93.5, 58.5, 156);
  }
  const passMaterial = paved_("g_dune", 15, 62, { vertexColors: true });
  for (const side of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(100, 420, 90, 330);
    geo.rotateX(-Math.PI / 2); geo.translate(side * 59, 0, -110);
    const p = geo.attributes.position, colors = [], low = new THREE.Color(0xa89088), high = new THREE.Color(0xffffff), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const h = duneHeight(p.getX(i), p.getZ(i));
      p.setY(i, h - 0.06);
      c.copy(low).lerp(high, Math.min(1, h / 4.5)); colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, passMaterial); mesh.receiveShadow = true; corridor.add(mesh);
  }
  // sand blowing across the pass
  const BLOWN = 500, blown = new Float32Array(BLOWN * 3), blownGeometry = new THREE.BufferGeometry();
  for (let i = 0; i < BLOWN; i++) blown.set([(random() - 0.5) * 60, 0.2 + random() * random() * 7, (random() - 0.5) * 60], i * 3);
  blownGeometry.setAttribute("position", new THREE.BufferAttribute(blown, 3));
  const wind = new THREE.Points(blownGeometry, new THREE.PointsMaterial({ color: 0xffc890, size: 0.06, transparent: true, opacity: 0.55, depthWrite: false }));
  wind.frustumCulled = false;
  scene.add(wind);
  floor(4.8, "g_stone", 0.015, 1.5, 162);

  let layer = corridor;
  function scatter(name, count, place, shadows = false) {
    library[name].updateMatrixWorld(true);
    const dummy = new THREE.Object3D(), spots = Array.from({ length: count }, (_, i) => place(i));
    library[name].traverse((o) => {
      if (!o.isMesh) return;
      const inst = new THREE.InstancedMesh(o.geometry, o.material, count);
      spots.forEach(([x, y, z, s, turn], i) => {
        dummy.position.set(x, y, z); dummy.scale.setScalar(s); dummy.rotation.set(0, turn, 0); dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix.clone().multiply(o.matrixWorld));
      });
      inst.castShadow = shadows; inst.receiveShadow = true;
      inst.frustumCulled = false;
      layer.add(inst);
    });
  }
  const beside = (min, max) => { const z = 25 - random() * 190, side = random() < 0.5 ? -1 : 1; return [roadX(z) + side * (min + random() * (max - min)), z]; };
  for (const [name, start] of [["cliff1", 0], ["cliff2", 1]]) {
    scatter(name, 10, (i) => { const x = ((i + start) % 2 ? 1 : -1) * (17 + random() * 20), z = 10 - Math.floor(i / 2) * 41 - start * 19 - random() * 9; return [x, duneHeight(x, z) - 1.2, z, 1.4 + random() * 1.4, random() * 6]; });
  }
  for (const name of ["Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3"]) {
    scatter(name, 16, () => { const [x, z] = beside(9, 13); return [x, -0.2, z, 0.3 + random() * 0.55, random() * 6]; }, true);
  }
  for (const name of ["Pebble_Round_1", "Pebble_Square_2"]) scatter(name, 90, () => { const [x, z] = beside(2.5, 8); return [x, -0.01, z, 0.5 + random() * 0.9, random() * 6]; });
  scatter("RockPath_Round_Wide", 26, (i) => [(random() - 0.5) * 2.2, -0.04, 16 - i * 7 - random() * 3, 0.9 + random() * 0.4, random() * 6]);
  scatter("RockPath_Square_Wide", 20, (i) => [(random() - 0.5) * 2.2, -0.06, 12 - i * 9 - random() * 3, 0.9 + random() * 0.3, random() * 6]);
  for (const [name, count, size] of [["Grass_Wispy_Short", 110, 0.55], ["Grass_Wispy_Tall", 60, 0.5], ["Bush_Common", 34, 0.55], ["Plant_7", 45, 0.8]]) {
    scatter(name, count, () => { const [x, z] = beside(3.4, 11); return [x, 0, z, size * (0.7 + random() * 0.7), random() * 6]; });
  }
  for (const [name, count, size] of [["DeadTree_1", 9, 0.42], ["DeadTree_3", 9, 0.34], ["TwistedTree_2", 7, 0.27]]) {
    scatter(name, count, () => { const [x, z] = beside(9.2, 12.5); return [x, -0.1, z, size * (0.8 + random() * 0.5), random() * 6]; }, true);
  }
  // ruined outposts and watchtowers along the pass, built from wall and roof modules
  function place(parent, name, x, y, z, turn = 0, size = 1) {
    const piece = library[name].clone(true);
    piece.position.set(x, y, z); piece.rotation.y = turn; piece.scale.setScalar(size); parent.add(piece); return piece;
  }
  function tower() {
    const g = new THREE.Group();
    for (const y of [0, 3]) for (let side = 0; side < 4; side++) for (const k of [-1, 1]) {
      const t = side * Math.PI / 2, door = y === 0 && side === 0 && k === -1;
      place(g, door ? "Wall_UnevenBrick_Door_Round" : "Wall_UnevenBrick_Straight", Math.sin(t) * 2 + Math.cos(t) * k, y, Math.cos(t) * 2 - Math.sin(t) * k, t);
    }
    place(g, "Roof_Tower_RoundTiles", 0, 6, 0, 0, 0.92);
    return g;
  }
  function camp() {
    const g = new THREE.Group();
    place(g, "Wall_UnevenBrick_Straight", -2, 0, 0); place(g, "Wall_UnevenBrick_Door_Round", 0, 0, 0); place(g, "Wall_UnevenBrick_Straight", 2, 0, 0);
    place(g, "Prop_Chimney", 3.4, 0, 0.2);
    place(g, "prop_Banner_1", -2.2, 0.6, 0.35);
    place(g, "Prop_Crate", -1.6, 0, 1.3, 0.4, 0.9); place(g, "prop_Barrel", 1.7, 0, 1.2); place(g, "prop_Barrel", 2.4, 0, 1.6, 1); place(g, "prop_Chest_Wood", 0.4, 0, 1.7, 0.2, 0.75);
    place(g, "prop_Torch_Metal", -0.95, 1.7, 0.2, 0, 1.5);
    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffa030 })); fire.position.set(-0.95, 2.3, 0.6); g.add(fire);
    return g;
  }
  [[-1, -16, camp], [1, -38, tower], [-1, -66, tower], [1, -84, camp], [-1, -112, camp], [1, -136, tower]].forEach(([side, z, make]) => {
    const g = make(); g.position.set(side * (make === tower ? 12.6 : 11.2), -0.15, z); g.rotation.y = -side * Math.PI / 2; corridor.add(g);
  });
  for (const side of [-1, 1]) scatter("Prop_WoodenFence_Single", 26, (i) => [side * 6.6, -0.05, 14 - i * 6.2 - (i % 3) * 1.4, 1, Math.PI / 2 + (random() - 0.5) * 0.25], true);
  scatter("pillar", 14, (i) => [(i % 2 ? 1 : -1) * 8.8, -0.1, 4 - Math.floor(i / 2) * 27 - random() * 5, 0.8 + random() * 0.5, random() * 6], true);
  for (let i = 0; i < 5; i++) { const gate = library.arch.clone(true); gate.rotation.y = Math.PI / 2; gate.position.set(0, 0, -30 - i * 36); gate.scale.set(1.2, 1.1, 1.45); corridor.add(gate); }

  // tall saguaro cacti, dark against the golden sky
  {
    const kinds = desertPlants(); kinds.forEach((k, i) => (library[`cactus${i}`] = k)); library.cactus = kinds[1];
    const side = (min, max) => () => { const z = 25 - random() * 190, x = (random() < 0.5 ? -1 : 1) * (min + random() * (max - min)); return [x, duneHeight(x, z) - 0.2, z, 0.6 + random() * 0.8, random() * 6]; };
    scatter("cactus", 34, side(10, 26), true);

    layer = wild; flatTo = 94;
    library.tower = tower();
    // furniture: every piece in a 40 m square that shares a material becomes one mesh
    const rooms = new Map(), mover = new THREE.Object3D();
    const furnish = (name, x, y, z, size, turn) => {
      library[name].updateMatrixWorld(true);
      mover.position.set(x, y - 0.03, z); mover.scale.setScalar(size); mover.rotation.set(0, turn, 0); mover.updateMatrix();
      library[name].traverse((o) => {
        if (!o.isMesh) return;
        const look = `${o.material.name}|${o.material.map?.source.uuid}|${o.material.color.getHexString()}`, key = `${look}|${Math.floor(x / 40)}|${Math.floor(z / 40)}`;
        if (!rooms.has(key)) rooms.set(key, { material: o.material, parts: [] });
        const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, n = src.attributes.position.count, g = new THREE.BufferGeometry();
        for (const [k, w] of [["position", 3], ["normal", 3], ["uv", 2]]) {           // unpack the compressed numbers
          const from = src.attributes[k], to = new Float32Array(n * w);
          if (from) for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) to[i * w + c] = from.getComponent(i, c);
          g.setAttribute(k, new THREE.BufferAttribute(to, w));
        }
        g.applyMatrix4(mover.matrix.clone().multiply(o.matrixWorld)); rooms.get(key).parts.push(g);
      });
    };
    // trees grown in C++ by space colonization: three to choose from
    [{ seed: 3, trunk: 1.9, w: 3.0, h: 1.7, points: 300, step: 0.32, leaf: 0.95 }, { seed: 11, trunk: 2.6, w: 2.5, h: 2.1, points: 280, step: 0.34, leaf: 0.95 }, { seed: 29, trunk: 1.3, w: 2.2, h: 1.3, points: 240, step: 0.28, leaf: 0.8, bloom: 0.3 }]
      .forEach((o, i) => { library[`grown${i}`] = tree(core, { ...o, thick: 1.25 }); });
    { const look = palmLooks(), box_ = new THREE.Box3(), size = new THREE.Vector3(); fx.translucent(look.leaf, 0x78a030, 0.2); sway(look.leaf);
      for (const name of ["palmtree", "palm"]) if (library[name]) { box_.setFromObject(library[name]).getSize(size); library[name] = palm(look, 5.4); const k = size.y / 6.3; library[name].scale.setScalar(k); library[`${name}2`] = palm(look, 4.6); library[`${name}2`].scale.setScalar(k); } }
    { const b = plantLooks().bark; b.map = maps.g_bark; b.normalMap = maps.g_bark_n; b.color.set(0xffffff); }
    fx.translucent(plantLooks().leaf, 0xa0c848, 0.3); sway(plantLooks().leaf);
    const cells = new Map();                                   // same piece, same 36 m square: drawn in one go
    for (let [name, x, z, turn, size, y] of map.places) {
      if (name === "cactus") name = `cactus${[0, 1, 5, 2, 4, 3, 0, 5][Math.floor(Math.abs(Math.sin(x * 12.7 + z * 7.3)) * 7.99)]}`;           // six kinds, chosen by the spot
      if (!library[name]) continue;
      if (/^(prop_|tent_[af]|rts_|hall_|pil_|torch|barrow|big_|dinner|table_round|tub|furnace|storagetent|watch_|gate_)/.test(name)) { furnish(name, x, y, z, size, turn); continue; }
      if (name === "palmtree" && library.palmtree2 && Math.abs(Math.round(x * 7)) % 2) name = "palmtree2";
      const key = `${name}|${Math.floor(x / 48)}|${Math.floor(z / 48)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push([x, y - 0.05, z, size, turn]);
    }
    for (const [key, spots] of cells) {
      const name = key.split("|")[0];
      library[name].updateMatrixWorld(true);
      const dummy = new THREE.Object3D();
      library[name].traverse((o) => {
        if (!o.isMesh) return;
        const inst = new THREE.InstancedMesh(o.geometry, o.material, spots.length);
        spots.forEach(([x, y, z, s, turn], i) => {
          dummy.position.set(x, y, z); dummy.scale.setScalar(s); dummy.rotation.set(0, turn, 0); dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix.clone().multiply(o.matrixWorld));
        });
        inst.computeBoundingSphere();
        inst.castShadow = !/tropic|bush|skull|coins|cactus|rock|Rock|Tree|stump|fence|crystals|reeds/.test(name); inst.receiveShadow = true;
        wild.add(inst);
        if (/tropic|bush|skull|reeds|thorn|coins|cactus|stump/.test(name)) { inst.reach = 62; inst.layers.set(1); patches.push(inst); }
      });
    }
    for (const { material, parts } of rooms.values()) {
      if (material.name.startsWith("tintb98560")) boulders.add(material);
      const m = new THREE.Mesh(mergeGeometries(parts), material); m.geometry.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; m.boundingSphere = m.geometry.boundingSphere; m.reach = 78; wild.add(m); patches.push(m);
    }
    {                                                          // the long bridge, with a ramp at each end
      const b = library.bridge_long.clone(true), along = (span.x1 - span.x0) / 26;
      b.rotation.y = Math.PI / 2; b.scale.set(1, 1, along); b.position.set((span.x0 + span.x1) / 2, DECK - 4.62, span.z); wild.add(b);
      let wood = null; b.traverse((o) => { if (o.isMesh) wood = o.material; });
      const long = Math.hypot(RAMP, DECK);
      for (const side of [-1, 1]) for (let k = 0; k < 8; k++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(long / 8 - 0.05, 0.1, 3.2), wood), f = (k + 0.5) / 8;
        plank.position.set((side < 0 ? span.x0 : span.x1) + side * RAMP * f, DECK * (1 - f) - 0.05, span.z); plank.rotation.z = side * -Math.atan2(DECK, RAMP); plank.castShadow = plank.receiveShadow = true; wild.add(plank);
      }
    }
    // water: ripples bend a mirrored sky and the low sun; the fountain adds rings where its streams land
    const waterLook = (drops) => new THREE.ShaderMaterial({ transparent: true, uniforms: { time: blown_, drops: { value: drops }, sun: { value: SUN }, night: skyUniforms.night, foamy: { value: drops[0].z } },
      vertexShader: "varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
      fragmentShader: `varying vec3 w; uniform float time, night, foamy; uniform vec3 drops[4]; uniform vec3 sun;
        float h(vec2 p){ float v = sin(p.x*1.9+time*1.1)*sin(p.y*2.3-time*.9)*.5 + sin((p.x+p.y)*4.7+time*1.9)*.18 + sin((p.x-p.y)*7.3-time*2.3)*.1;
          if (foamy > 0.) { v *= .35; for (int i=0;i<4;i++){ float d = distance(p, drops[i].xy); v += sin(d*22.-time*9.)*exp(-d*2.4)*.9; } } else v *= .3; return v; }
        void main(){ vec2 p = w.xz; float e = .04, a = h(p); vec3 n = normalize(vec3((a-h(p+vec2(e,0.)))*.09/e, 1., (a-h(p+vec2(0.,e)))*.09/e)), v = normalize(cameraPosition - w), r = reflect(-v, n); r.y = abs(r.y);
          vec3 sky = mix(vec3(1.25,.72,.32), vec3(.34,.30,.42), smoothstep(0.,.55,r.y)); sky = mix(sky, vec3(.05,.08,.2), night);
          float f = .05 + .95*pow(1.-max(dot(n,v),0.),4.); vec3 deep = mix(vec3(.02,.13,.15), vec3(.07,.30,.30), max(dot(n,v),0.)*.8);
          vec3 c = mix(deep, sky, f) + vec3(1.6,1.1,.6)*pow(max(dot(r,sun),0.),180.)*(1.-night)*2.;
          if (foamy > 0.) for (int i=0;i<4;i++) c += vec3(.75,.85,.9)*smoothstep(.34,.0,distance(p,drops[i].xy))*(.55+.45*sin(time*17.+p.x*31.+p.y*23.));
          gl_FragColor = vec4(c, clamp(.50 + f * .6 + (foamy > 0. ? 0. : .4), 0., .96));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    
    {
      const fall = [0.785, 2.356, 3.927, 5.498], land = fall.map((a) => V(Math.cos(a) * 1.8, -3 + Math.sin(a) * 1.8, 1)), look = waterLook(land);
      for (const [r, y] of [[2.2, 0.7], [0.52, 1.95]]) { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), look); m.rotation.x = -Math.PI / 2; m.position.set(0, y, -3); wild.add(m); }
      const stream = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: blown_ },
        vertexShader: "varying vec2 u; varying vec3 n, e; void main(){ u = uv; vec4 p = modelViewMatrix * vec4(position,1.); n = normalMatrix * normal; e = -p.xyz; gl_Position = projectionMatrix * p; }",
        fragmentShader: `varying vec2 u; varying vec3 n, e; uniform float time; float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9,78.2)))*43758.5); }
          float nn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
          void main(){ float s = nn(vec2(u.y*7., u.x*9.-time*5.))*.6 + nn(vec2(u.y*15., u.x*22.-time*9.))*.4, rim = 1.-abs(dot(normalize(n),normalize(e)));
            gl_FragColor = vec4(mix(vec3(.30,.48,.55), vec3(1.05,1.02,.95), smoothstep(.45,.8,s)+rim*.35), .35+.5*smoothstep(.3,.75,s)+rim*.25);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }` });
      const arc = (a, r0, y0, up, r1, y1, thick) => { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12, r = r0 + (r1 - r0) * t; pts.push(V(Math.cos(a) * r, y0 + (y1 - y0) * t + up * 4 * t * (1 - t), -3 + Math.sin(a) * r)); } wild.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, thick, 7), stream)); };
      for (const a of fall) arc(a, 1.28, 1.98, 0.2, 1.8, 0.7, 0.07);
      for (let i = 0; i < 8; i++) arc(i / 8 * 6.283, 0.03, 2.0, 0.75, 0.42, 1.95, 0.026);
    }
    pondLife = createPond({ parent: wild, falls: map.falls, pools: map.pools, clock: blown_, SUN, night: skyUniforms.night, sandMaterial: paved_("g_sand", 1, 1), fx });
    schools.push(pondLife.koi, koiSchool(5, blown_, (i) => ({ x0: 0, z0: -3, r: 1.42, wander: 0.14, start: i * 1.26, speed: (i % 2 ? 1 : -1) * 0.42, y: 0.5, bob: 0.03, size: 0.36 + (i % 3) * 0.05 }), "1.3"));
    wild.add(schools[1]);
    // the fall: a cliff with carved cracks (displaced from noise), a sheet of water over its lip
    let cliffTop = null;
    if (map.falls) {
      const [X, Z] = map.falls, h2 = (x, y) => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return q - Math.floor(q); }, n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (h2(i, j) * (1 - a) + h2(i + 1, j) * a) * (1 - b) + (h2(i, j + 1) * (1 - a) + h2(i + 1, j + 1) * a) * b; };
      const cols = 96, rows = 58, g = new THREE.PlaneGeometry(1, 1, cols, rows), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) * 2, v = p.getY(i) + 0.5, wall_ = Math.min(1, v / 0.72), roof = Math.max(0, (v - 0.72) / 0.28), edge = 1 - Math.pow(Math.abs(u), 5), x = u * 7.2, top = (6.6 + (n2(x * 0.45, 3) - 0.5) * 2.4 - Math.exp(-((x / 1.5) ** 2)) * 0.9) * (0.35 + 0.65 * edge), y = wall_ * top - 0.6;
        const strata = Math.floor(y * 1.35 + n2(x * 0.5, y) * 1.6), step_ = (h2(strata, 5) - 0.5) * 0.75, crack = Math.pow(1 - Math.abs(2 * n2(x * 1.15 + n2(y, x) * 1.2, y * 0.35 + 7) - 1), 16) * 0.75, lump = (n2(x * 0.8, y * 0.8) - 0.5) * 1.5 + (n2(x * 2.6, y * 2.6) - 0.5) * 0.45;
        const gorge = Math.exp(-((x / 1.7) ** 2)) * 0.5, front = -(Math.abs(u) ** 2.2) * 2.6 - y * 0.14 + step_ + lump - crack - gorge;
        p.setXYZ(i, X + x + (n2(y * 0.7, 9) - 0.5) * 0.5, y - roof * roof * 1.5, Z + front * (1 - roof) + (front - 4.6) * roof);
      }
      g.computeVertexNormals(); { const n = g.attributes.normal; cliffTop = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i) - X; if (n.getY(i) > 0.45 && p.getY(i) > 0.3 && Math.abs(x) > 1.5 && Math.abs(x) < 6.4 && p.getZ(i) > Z - 4.2 && h2(i, 3) > 0.9 && cliffTop.length < 60) cliffTop.push([p.getX(i), p.getZ(i), p.getY(i) - 0.08]); } }
      const rock = new THREE.MeshStandardMaterial(), m = new THREE.Mesh(g, rock); m.castShadow = m.receiveShadow = true; wild.add(m); boulders.add(rock);
      wild.add(cascade(X, Z, blown_, skyUniforms.night, SUN));
      // boulders at the foot, half in the water, rounded by it
      for (const [dx, dz, r, flat_] of [[-1.9, 1.5, 0.75, 0.7], [1.95, 1.25, 0.95, 0.75], [-2.9, 2.5, 0.5, 0.6], [2.95, 2.35, 0.42, 0.7], [0.75, 1.0, 0.5, 0.8], [-0.8, 0.95, 0.42, 0.9], [-3.7, 1.3, 0.8, 0.8], [3.9, 1.1, 0.7, 0.8]]) {
        const g = mergeVertices(new THREE.IcosahedronGeometry(r, 4).deleteAttribute("normal").deleteAttribute("uv")), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (n2(x / r * 1.3 + dx * 9, z / r * 1.3 + y / r) - 0.5) * 0.55 + (n2(x / r * 3.1 + dz, y / r * 3.1 + z / r) - 0.5) * 0.16; p.setXYZ(i, x * k, y * k * flat_, z * k); }
        g.translate(X + dx, 0.02, Z + dz); g.computeVertexNormals(); const m = new THREE.Mesh(g, rock); m.castShadow = m.receiveShadow = true; wild.add(m);
      }
    }
    // ferns: fronds cut out of flat cards with an alpha mask, bent over, in clumps round the water
    {
      const c = document.createElement("canvas"); c.width = 96; c.height = 256; const g = c.getContext("2d");
      for (let i = 0; i < 26; i++) for (const s of [-1, 1]) { const t = i / 26, y = 250 - t * 244, l = 44 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.2)); g.save(); g.translate(48, y); g.scale(s, 1); g.rotate(-0.5); const v = 0.75 + (i % 3) * 0.12; g.fillStyle = `rgb(${72 * v},${128 * v},${48 * v})`; g.beginPath(); g.moveTo(0, 5); for (let k = 0; k <= 7; k++) g.lineTo(l * k / 7, -5.5 * (1 - k / 7) - (k % 2) * 2.4); for (let k = 7; k >= 0; k--) g.lineTo(l * k / 7, 5 * (1 - k / 7) + (k % 2) * 2.2); g.fill(); g.restore(); }
      g.strokeStyle = "#5d7a36"; g.lineWidth = 3; g.beginPath(); g.moveTo(48, 255); g.lineTo(48, 6); g.stroke();
      const map_ = new THREE.CanvasTexture(c); map_.colorSpace = THREE.SRGBColorSpace; const frond = [];
      for (let k = 0; k < 9; k++) { const q = new THREE.PlaneGeometry(0.42, 1.25, 1, 4).translate(0, 0.625, 0), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, y * y * 0.62); p.setY(i, y * (1.05 - y * 0.42)); } q.computeVertexNormals(); q.rotateY(k * 0.698 + (k % 2) * 0.25); q.scale(1, 0.75 + (k % 3) * 0.2, 1); frond.push(q); }
      const m = new THREE.MeshStandardMaterial({ map: map_, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 }); fx.translucent(m, 0xa8e050, 0.5); sway(m);
      const spots = []; for (let i = 0; i < 900 && spots.length < 70; i++) { const x = -78 + random() * 34, z = -44 + random() * 30, d = pondLife.inside(x, z); if (d < -0.5 && d > -3.2 && Math.abs(z - span.z) > 3.2 && !map.solids.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < (r * 0.75) ** 2)) spots.push([x, z, 0.6 + random() * 0.6, random() * 6]); }
      if (cliffTop) for (const [x, z, y] of cliffTop) spots.push([x, z, 0.45 + random() * 0.6, random() * 6, y]);
      const inst = new THREE.InstancedMesh(mergeGeometries(frond), m, spots.length), d = new THREE.Object3D(); spots.forEach(([x, z, k, t, y = 0], i) => { d.position.set(x, y, z); d.scale.setScalar(k); d.rotation.y = t; d.updateMatrix(); inst.setMatrixAt(i, d.matrix); }); inst.computeBoundingSphere(); inst.receiveShadow = true; inst.reach = 50; wild.add(inst); patches.push(inst);
    }
    // flames: one small shader, drawn wherever a torch or a forge stands
    {
      const fires = map.places.filter((p) => p[0] === "torch" || p[0] === "furnace"), flame = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1.6).translate(0, 0.62, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: blown_ },
        vertexShader: "varying vec2 u; varying float k; void main(){ u = uv; vec4 c = modelViewMatrix * instanceMatrix * vec4(0.,0.,0.,1.); float s = length(instanceMatrix[0].xyz); k = instanceMatrix[3].x + instanceMatrix[3].z; c.xy += position.xy * s; gl_Position = projectionMatrix * c; }",
        fragmentShader: `varying vec2 u; varying float k; uniform float time; float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9,78.2)))*43758.5); }
          float nn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
          void main(){ float y = u.y, t = time*2.6 + k; float x = (u.x-.5)*2. + (nn(vec2(y*3.-t, k))-.5)*.9*y; float body = 1. - smoothstep(.0, .62*(1.-y)*(.5+.5*smoothstep(0.,.25,y))+.02, abs(x));
            body *= .55 + .75*nn(vec2(x*3.+k, y*4.-t*1.4)); body *= smoothstep(0.,.08,y); gl_FragColor = vec4(mix(vec3(1.,.22,.03), vec3(1.5,1.05,.45), smoothstep(.35,.95,body)), 1.)*body*1.5;
            #include <colorspace_fragment>
          }` }), fires.length), d = new THREE.Object3D();
      fires.forEach(([name, x, z, , size], i) => { d.position.set(x, name === "torch" ? 1.72 * size : 0.4, z); d.scale.setScalar(name === "torch" ? 0.55 * size : 1.0); d.updateMatrix(); flame.setMatrixAt(i, d.matrix); });
      flame.frustumCulled = false; flame.renderOrder = 2; wild.add(flame);
      for (const [name, x, z] of fires) if (name === "furnace") { const l = new THREE.PointLight(0xff7a2a, 12, 7, 1.8); l.position.set(x, 1.4, z); wild.add(l); }
    }
    // gates: rune light that turns slowly over the stones
    for (const [, x, z] of map.gates) gateLights.push(V(x, 0, z));
    // cliffs close the country in
    for (const name of ["cliff1", "cliff2"]) scatter(name, 6, (i) => { const x = (i % 2 ? 1 : -1) * (108 + random() * 34), z = 60 - random() * 290; return [x, desert(x, z) - 1.6, z, 1.8 + random() * 1.8, random() * 6]; });
    scatter("cactus", 26, () => { const x = (random() < 0.5 ? -1 : 1) * (95 + random() * 14), z = 50 - random() * 260; return [x, desert(x, z) - 0.3, z, 0.8 + random() * 1.2, random() * 6]; });
    // streets
    const street = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), paved_("g_stone", w / 3.2, d / 3.2)); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.02 + z * 0.00001, z); m.receiveShadow = true; wild.add(m); };
    street(11, 66, 0, 16); street(56, 5, 0, 12); street(22, 14, 0, 4); street(40, 36, 0, -166);
    // grass: thousands of small tufts in squares, only the near squares are drawn
    const blades = [];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, r = i ? 0.16 : 0, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.34 + (i % 3) * 0.1, w = 0.035, lx = Math.cos(a) * 0.13, lz = Math.sin(a) * 0.13;
      blades.push(x - w, 0, z, x + w, 0, z, x + lx, h, z + lz);
    }
    const tuft = new THREE.BufferGeometry();
    tuft.setAttribute("position", new THREE.Float32BufferAttribute(blades, 3));
    tuft.setAttribute("normal", new THREE.Float32BufferAttribute(blades.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const grassMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 1, emissive: 0x2a2608 });
    const free = (x, z) => !(Math.abs(z - span.z) < 2.4 && x > span.x0 - 4 && x < span.x1 + 4) && Math.hypot(x + 60, z + 28) > 10.5 && Math.hypot(x + 68, z + 23) > 6.5 && Math.hypot(x + 52, z + 34) > 5.5 && !map.solids.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < (r + 0.3) ** 2);
    const paved = (x, z) => Math.abs(x) < 5.8 && z > -18 || (Math.abs(x) < 28.5 && Math.abs(z - 12) < 3) || (Math.abs(x) < 11.5 && Math.abs(z - 4) < 7.5) || (Math.abs(x) < 2.8 && z > -140) || (Math.abs(x) < 20 && z < -148 && z > -184);
    const wind = { value: 0 };
    grassMaterial.onBeforeCompile = (shader) => {                              // tips bend, gusts travel across the field
      shader.uniforms.wind = wind;
      shader.vertexShader = `uniform float wind;
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      ` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vec2 at = instanceMatrix[3].xz;
        float gust = n2(at * 0.09 - vec2(wind * 0.7, wind * 0.25)) - 0.35;
        transformed.xz += vec2(0.9, 0.35) * (gust * 0.55 + sin(wind * 3. + at.x + at.y) * 0.03) * position.y;`);
    };
    blow = wind;
    fx.translucent(grassMaterial, 0xffd860, 0.34);
    const fields = new Map();
    const grow = (count, place, tint) => {
      for (let i = 0; i < count; i++) {
        const [x, z] = place();
        if (x < -92 || x > 92 || z > 54 || paved(x, z) || !free(x, z)) continue;
        const rich = fineNoise(x, z) * 1.6 + patchNoise(x, z);                  // clumps and bare spots
        if (random() > 0.5 + rich * 2.2) continue;
        const key = `${Math.floor(x / 20)}|${Math.floor(z / 20)}`;
        if (!fields.has(key)) fields.set(key, []);
        fields.get(key).push([x, z, Math.max(0.45, 0.85 + rich * 1.3 + random() * 0.4), tint[Math.floor(Math.min(0.999, Math.max(0, 0.5 + patchNoise(x, z) * 1.6 + (random() - 0.5) * 0.3)) * tint.length)]]);
      }
    };
    const around = (cx, cz, rx, rz) => () => { const a = random() * 6.283, r = Math.sqrt(random()); return [cx + Math.cos(a) * r * rx, cz + Math.sin(a) * r * rz]; };
    const green = [0x7f9a2c, 0x97a834, 0x6c8a28, 0xb0a840], dry = [0xc89a48, 0xb8863c, 0xd8b058];
    grow(9000, around(-60, -30, 38, 40), green);
    grow(6500, around(0, 16, 48, 44), green);
    grow(5000, around(-58, -95, 34, 30), dry);
    grow(3000, around(62, -115, 30, 30), dry);
    grow(14000, () => [(random() - 0.5) * 182, 52 - random() * 236], dry);
    for (const list of fields.values()) {
      const inst = new THREE.InstancedMesh(tuft, grassMaterial, list.length), dummy = new THREE.Object3D(), c = new THREE.Color();
      list.forEach(([x, z, s, color], i) => { dummy.position.set(x, 0, z); dummy.scale.set(s, s, s); dummy.rotation.y = random() * 6; dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix); inst.setColorAt(i, c.set(color)); });
      inst.computeBoundingSphere(); inst.layers.set(1); wild.add(inst); patches.push(inst);
    }
    for (const [x, z] of [[-14, -52], [18, -68], [-16, -112], [20, -122], [-50, -20], [-70, -40], [-46, -84], [-70, -106], [52, -40], [68, -62], [48, -100], [70, -116]]) {   // where monsters gather
      const bones = new THREE.Mesh(new THREE.RingGeometry(3.0, 3.4, 36), new THREE.MeshBasicMaterial({ color: 0x3a1810, transparent: true, opacity: 0.4, depthWrite: false }));
      bones.rotation.x = -Math.PI / 2; bones.position.set(x, 0.04, z); wild.add(bones);
    }
    const fade_ = painted(64, "#000", (g, n) => { const f = g.createLinearGradient(0, 0, 0, n); f.addColorStop(0, "#000"); f.addColorStop(1, "#fff"); g.fillStyle = f; g.fillRect(0, 0, n, n); });
    for (const [x, z] of map.chests) {
      const g = new THREE.Group(), box = library.prop_Chest_Wood.clone(true), coins = library.prop_Coin_Pile_2.clone(true);
      box.scale.setScalar(1.15); box.rotation.y = x * 7; coins.scale.setScalar(3); coins.position.set(0.9, 0, 0.5); coins.visible = false;
      const light = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 5, 16, 1, true), new THREE.MeshBasicMaterial({ map: fade_, color: 0xffd060, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      light.position.y = 2.5; g.add(box, coins, light); g.position.set(x, 0, z); wild.add(g); chests.push({ g, coins, light, open: false });
    }
    layer = corridor; flatTo = 9.5;
    const stand = (parent, name, x, z, turn = 0, size = 1) => place(parent, name, x, -0.1, z, turn, size);
    for (const [x, z] of [[-9.5, -26], [9.5, -52], [-9.5, -96], [9.5, -122]]) stand(corridor, "statue_knight", x, z, -Math.sign(x) * Math.PI / 2, 0.9);
    scatter("skull", 14, () => { const [x, z] = beside(2.8, 7); return [x, -0.05, z, 0.7 + random() * 0.5, random() * 6]; }, true);
    scatter("palm", 16, () => { const [x, z] = beside(7.5, 9); return [x, -0.1, z, 0.6 + random() * 0.6, random() * 6]; }, true);
  }

  // ---------- characters ----------
  const state = (root, size) => ({ root, size, poses: [], legs: [], own: [], home: V(0, 0, 0), target: V(0, 0, 0), yaw: 0, face: 0, act: 0, hit: 0, dead: 0, alive: true, walk: 0, moving: 0, offset: Math.random() * 6, placed: false });
  function skinned(name, size) {
    const hero = HELD[name] !== undefined, gltf = rigs[hero ? `h_${name}` : name];
    const root = new THREE.Group(), turn = new THREE.Group(), model = SkeletonUtils.clone(gltf.scene), own = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.frustumCulled = false;
      const m = o.material = o.material.clone(), key = m.name;
      if (hero) {
        m.map = maps[key] || null; m.color.set(0xffffff); m.roughness = 0.85; m.metalness = 0; m.side = THREE.DoubleSide;
        if (/Hair/.test(key)) m.color.set(HAIR[name]);
        if (/Ranger|Peasant/.test(key)) m.color.set(CLOTH[name]);
        m.emissive.copy(m.color); m.emissiveMap = m.map; m.emissiveIntensity = 0.07;   // readable at dusk
      } else { if (name === "Wolf" || RIGS[name]) { m.color.multiplyScalar(name === "Wolf" ? 1.5 : 1.25); if (m.map) m.emissiveMap = m.map; m.emissive.copy(m.color); m.emissiveIntensity = 0.25; } else { m.color.multiplyScalar(1.7); m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 0.1; } }
      own.push([m, m.emissive.clone(), m.emissiveIntensity]);
    });
    turn.add(model); root.add(turn);
    turn.rotation.y = Math.PI / 2;                                    // the models face +z, the game faces +x
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    turn.scale.setScalar((RIGS[name] ? RIGS[name].tall : name === "Wolf" ? 1.35 : name === "Imp" ? 1.45 : name === "Puglin" ? 1.75 : 1.9) / (box.max.y - box.min.y));
    const hands = {};
    for (const [side, make] of hero ? HELD[name] : []) {
      const hand = model.getObjectByName(`hand_${side}`), item = make(), grip = new THREE.Group();
      model.updateMatrixWorld(true);
      grip.add(item); hand.add(grip); (hands[side] = grip).first = item;
      grip.scale.setScalar(1 / hand.getWorldScale(V(0, 0, 0)).x * turn.scale.x);
      grip.position.set(0, 0.08, 0.02); grip.rotation.set(Math.PI / 2, 0, 0);    // held across the fist
      item.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    }
    const mixer = new THREE.AnimationMixer(model), actions = {}, beast = name === "Wolf", big = RIGS[name];   // wolf, golem and troll bring their own clips
    const fit = beast ? Object.fromEntries(gltf.animations.map((c) => [c.name.split("_")[0], c])) : big ? shortClips(gltf, name) : fitted(model);
    const wants = beast ? { idle: "idle", run: "run", attack: ["attack"], die: "die" } : big ? { idle: big.idle, run: big.run, attack: big.attack, die: big.die }
      : { idle: "Idle_Loop", run: hero || name === "Puglin" ? "Jog_Fwd_Loop" : "Walk_Loop", attack: [].concat(ATTACK[name] || "Punch_Cross"), die: "Death01", ...(hero ? { sprint: "Sprint_Loop", roll: "Roll" } : {}) };
    const ready = (clip, once) => { const action = mixer.clipAction(fit[clip]); if (once) { action.setLoop(THREE.LoopOnce); action.clampWhenFinished = true; } action.play(); action.setEffectiveWeight(0); return action; };
    actions.idle = ready(wants.idle); actions.idle.setEffectiveWeight(1); actions.run = wants.run === wants.idle ? null : ready(wants.run);
    actions.attacks = wants.attack.map((c) => ready(c, true)); if (wants.die) actions.die = ready(wants.die, true);
    if (wants.sprint) { actions.sprint = ready(wants.sprint); actions.roll = ready(wants.roll, true); }
    root.scale.setScalar(size);
    scene.add(root);
    return Object.assign(state(root, size), { own, mixer, actions, hands, name, turn, was: { act: false, dead: false } });
  }
  function animate(a, dt, time) {
    const acting = a.act > 0 && a.alive, { idle, run, attacks, die, sprint, roll } = a.actions;
    if (acting && !a.was.act) {
      a.strike = attacks.length ? attacks[((a.combo || 1) - 1) % attacks.length] : null;
      if (a.strike) { a.strike.reset().play(); a.strike.timeScale = Math.max(1, a.strike.getClip().duration / 0.55); }
      a.swingLeft = 0.5;
    }
    if (roll && a.rolling && !a.was.roll) { roll.reset().play(); roll.timeScale = roll.getClip().duration / 0.5; a.rollLeft = 0.5; }
    if (die && !a.alive && !a.was.dead) die.reset().play();
    a.was.act = acting; a.was.dead = !a.alive; a.was.roll = a.rolling;
    a.swingLeft = a.alive ? Math.max(0, (a.swingLeft || 0) - dt) : 0; a.rollLeft = a.alive ? Math.max(0, (a.rollLeft || 0) - dt) : 0;
    a.fast = (a.fast || 0) + ((a.running ? 1 : 0) - (a.fast || 0)) * damp(dt, 8);
    const down = a.alive ? 0 : 1, tumble = Math.min(1, a.rollLeft / 0.1), hit = Math.min(1, a.swingLeft / 0.12) * (1 - tumble), rest = (1 - down) * (1 - hit) * (1 - tumble);
    die?.setEffectiveWeight(down); roll?.setEffectiveWeight(tumble * (1 - down));
    for (const s of attacks) s.setEffectiveWeight(s === a.strike ? hit * (1 - down) : 0);
    run?.setEffectiveWeight(rest * a.walk * (sprint ? 1 - a.fast : 1)); sprint?.setEffectiveWeight(rest * a.walk * a.fast);
    idle.setEffectiveWeight(run ? rest * (1 - a.walk) : 1);
    if (!run) idle.timeScale = RIGS[a.name].still ? a.walk * 1.2 : 0.6 + a.walk * 1.4;
    a.mixer.update(dt);
    const knock = a.hit > 0 ? Math.sin(a.hit * 40) * a.hit * 0.3 : 0, lunge = !attacks.length && a.swingLeft > 0 ? Math.sin((1 - a.swingLeft / 0.5) * Math.PI) : 0;
    a.root.rotation.set(0, a.yaw, 0);
    a.turn.rotation.x = die ? 0 : lunge * 0.55 + a.dead * 1.5;                      // the troll has no clips for this: lean and fall
    a.root.position.set(a.home.x + knock + Math.cos(a.yaw) * lunge * 0.7, ground(a.home.x, a.home.z), a.home.z - Math.sin(a.yaw) * lunge * 0.7);
  }
  // the knight's file holds one long fight practice: two good swings are cut out of it
  function shortClips(gltf, name) {
    const out = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
    if (name !== "Defender") return out;
    const long = gltf.animations.find((c) => c.name.startsWith("Attack")), cut = THREE.AnimationUtils.subclip;
    return { Walk: gltf.animations.find((c) => c.name.startsWith("Walk")), Death: gltf.animations.find((c) => c.name.startsWith("Death")), Swing1: cut(long, "Swing1", 30, 62, 24), Swing2: cut(long, "Swing2", 122, 154, 24) };
  }
  const HANDY = { gio: "r", nino: "l", tekla: "r", luka: "r", sandro: "r", keti: "r" };
  function rearm(a, id) {                                          // the weapon you wear is the weapon you see
    if (!a.hands || a.wears === id) return;
    a.wears = id;
    for (const side of a.name === "keti" ? ["r", "l"] : [HANDY[a.name]]) {
      const grip = a.hands[side], make = weaponFor(a.name, id);
      if (!grip) continue;
      grip.clear(); const item = make ? make() : grip.first;
      item.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      grip.add(item);
    }
  }
  function actor(name, size = 1) {
    if (HELD[name] || rigs[name]) return skinned(name, size);
    const root = new THREE.Group(), poses = ["a", "b"].map((p) => library[`${name}_${p}`].clone(true));
    const own = [];
    poses.forEach((pose, i) => {
      pose.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); own.push([o.material, o.material.emissive.clone(), o.material.emissiveIntensity]); } });
      pose.visible = i === 0; root.add(pose);
    });
    root.scale.setScalar(size);
    scene.add(root);
    const legs = ["legL", "legR"].map((n) => poses[0].getObjectByName(n)).filter(Boolean);
    return { root, poses, legs, own, size, home: V(0, 0, 0), target: V(0, 0, 0), yaw: 0, face: 0, act: 0, hit: 0, dead: 0, alive: true, walk: 0, moving: 0, offset: Math.random() * 6, placed: false };
  }
  function pose(a, dt, time) {
    a.act = Math.max(0, a.act - dt); a.hit = Math.max(0, a.hit - dt);
    a.dead = a.alive ? 0 : Math.min(1, a.dead + dt * 1.8);
    a.home.lerp(a.target, damp(dt, 16));
    a.yaw += Math.atan2(Math.sin(a.face - a.yaw), Math.cos(a.face - a.yaw)) * damp(dt, 14);
    const speed = a.alive ? Math.min(1, Math.max(a.moving, a.home.distanceTo(a.target) * 5)) : 0;
    a.walk += (speed - a.walk) * damp(dt, 10);
    if (a.mixer) { animate(a, dt, time); flash(a); return; }
    const acting = a.act > 0 && a.alive;
    a.poses[0].visible = !acting; a.poses[1].visible = acting;
    const lunge = acting ? Math.sin((1 - a.act / 0.35) * Math.PI) * 0.3 : 0, knock = a.hit > 0 ? Math.sin(a.hit * 40) * a.hit * 0.3 : 0;
    a.root.rotation.set(0, a.yaw, -a.dead * 1.45, "YXZ");
    a.root.position.set(a.home.x + Math.cos(a.yaw) * lunge + knock,
      Math.sin(time * 2.4 + a.offset) * 0.015 + Math.abs(Math.sin(time * 10 + a.offset)) * 0.08 * a.walk - a.dead * a.dead * 0.1,
      a.home.z - Math.sin(a.yaw) * lunge);
    const swing = Math.sin(time * 10 + a.offset) * 0.6 * a.walk;
    a.legs.forEach((l, i) => (l.rotation.z = i ? -swing : swing));
    flash(a);
  }
  function flash(a) {
    for (const [m, color, strength] of a.own) {
      if (a.hit > 0.08) { m.emissive.set(0xffffff); m.emissiveIntensity = 0.6; } else { m.emissive.copy(color); m.emissiveIntensity = strength; }
    }
  }

  const HEROES = ["gio", "nino", "tekla", "luka", "sandro", "keti"];
  function person(spec) {
    const own = spec.model === "Monk" || spec.model === "Priest", gltf = rigs[own ? spec.model : `h_${spec.model}`];
    const root = new THREE.Group(), model = SkeletonUtils.clone(gltf.scene), tint = new THREE.Color(spec.tint || "#ffffff");
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.frustumCulled = false;
      const m = o.material = o.material.clone();
      if (!own) { m.map = maps[m.name] || null; m.color.set(/Ranger|Peasant/.test(m.name) ? tint : 0xffffff); m.side = THREE.DoubleSide; }
      else { m.color.setRGB(1.5, 1.4, 1.3); m.side = THREE.DoubleSide; }
      m.metalness = 0; m.roughness = 0.9; m.emissive.copy(m.color); m.emissiveMap = m.map; m.emissiveIntensity = 0.06;
    });
    root.add(model);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    model.scale.multiplyScalar(1.85 * (spec.size || 1) / (box.max.y - box.min.y));
    const mixer = new THREE.AnimationMixer(model), fit = own ? {} : fitted(model);
    const idle = mixer.clipAction(own ? gltf.animations[0] : fit[spec.pose] || fit.Idle_Loop), walk = own || !spec.walk ? null : mixer.clipAction(fit.Walk_Loop);
    idle.play(); idle.time = Math.random() * 2; walk?.play(); walk?.setEffectiveWeight(0);
    const mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: 0xffd23a }));
    mark.position.y = 2.65; mark.visible = false; root.add(mark);
    root.position.set(spec.at[0], 0, spec.at[1]); wild.add(root);
    let length = 0; const legs = [];
    (spec.walk || []).forEach((a, i, all) => { const b = all[(i + 1) % all.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); legs.push([a, b, d]); length += d; });
    return { spec, root, model, mixer, idle, walk, mark, legs, length, x: spec.at[0], z: spec.at[1], offset: Math.random() * 40 };
  }
  const people = map.npcs.map(person);
  const flock = Array.from({ length: 9 }, (_, i) => { const bird = library.raven.clone(true); wild.add(bird); return { bird, i }; });
  function life(dt, time, me) {
    for (const p of people) {
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      p.root.visible = d < (lite ? 40 : 60);
      if (!p.root.visible) continue;
      let facing = null;
      if (p.legs.length && d > 3.2) {
        let along = ((time + p.offset) * 1.15) % p.length, k = 0;
        while (along > p.legs[k][2]) along -= p.legs[k++][2];
        const [a, b, len] = p.legs[k];
        p.x = a[0] + (b[0] - a[0]) * along / len; p.z = a[1] + (b[1] - a[1]) * along / len;
        facing = Math.atan2(b[0] - a[0], b[1] - a[1]);
      } else if (d < 9) facing = Math.atan2(me.x - p.x, me.z - p.z);
      if (facing !== null) p.root.rotation.y = facing;
      const moving = p.walk && d > 3.2 ? 1 : 0;
      p.walk?.setEffectiveWeight(moving); p.idle.setEffectiveWeight(1 - moving);
      p.root.position.set(p.x, ground(p.x, p.z), p.z);
      p.mark.rotation.y = time * 2; p.mark.position.y = 2.65 + Math.sin(time * 3) * 0.1;
      p.mixer.update(dt);
    }
    for (const { bird, i } of flock) {
      const castle = i < 6, a = time * (0.22 + i * 0.012) + i * 1.9, r = 12 + (i % 3) * 6;
      bird.position.set(Math.cos(a) * r, (castle ? 17 : 13) + Math.sin(a * 2 + i) * 1.5, (castle ? -165 : 12) + Math.sin(a) * r);
      bird.rotation.set(0, -a, Math.sin(time * 6 + i) * 0.25); bird.scale.setScalar(1.3);
    }
    for (const patch of patches) patch.visible = Math.hypot(patch.boundingSphere.center.x - camera.position.x, patch.boundingSphere.center.z - camera.position.z) < (patch.reach || 50) * (lite ? 0.65 : 1) + (patch.reach ? patch.boundingSphere.radius : 0);
  }
  let flying = 0;
  let dusk = 0, ending = false;
  const night = { hemi: [new THREE.Color(0xa9bfe0), new THREE.Color(0x6078c0)], sun: [new THREE.Color(0xffcb90), new THREE.Color(0x90a8ff)], rim: [new THREE.Color(0x9fb0ff), new THREE.Color(0x4050c0)], fog: [new THREE.Color(0xc4863e), new THREE.Color(0x101830)] };
  function sunset(dt) {
    dusk = Math.max(0, Math.min(1, dusk + (ending ? dt / 6 : -dt)));
    skyUniforms.night.value = dusk;
    hemi.color.lerpColors(...night.hemi, dusk); sun.color.lerpColors(...night.sun, dusk); rim.color.lerpColors(...night.rim, dusk); scene.fog.color.lerpColors(...night.fog, dusk);
    sun.intensity = 5 - dusk * 3.4;
  }
  const heroes = [0, 1, 2].map((i) => Object.assign(actor(HEROES[i]), { kind: i })), foes = Array(14).fill(null);
  const wagon = library.wagon.clone(true);
  wagon.rotation.y = Math.PI / 2;
  scene.add(wagon);
  const lantern = new THREE.PointLight(0xffb050, 14, 11, 1.8);
  wagon.add(lantern); lantern.position.set(1.45, 1.35, 0.95);
  const spell = new THREE.PointLight(0xffffff, 0, 9, 1.6);
  scene.add(spell);

  // ground marks: where an enemy is about to strike, and where a skill lands
  const flat = (geometry, color, opacity) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m;
  };
  const edge = new THREE.RingGeometry(0.93, 1, 48), fill = new THREE.CircleGeometry(1, 48);
  const warnings = Array.from({ length: 26 }, () => ({ edge: flat(edge, 0xff3020, 0.95), fill: flat(fill, 0xff3020, 0.3) }));
  const rings = Array.from({ length: 6 }, () => ({ mesh: flat(edge, 0xffffff, 1), time: 0, radius: 1 }));
  const tracers = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
    m.visible = false; scene.add(m); return { mesh: m, time: 0 };
  });
  let ringNext = 0, tracerNext = 0;

  const beacon = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 7, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.y = 3.5;
  const circle = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.07, 8, 48), new THREE.MeshBasicMaterial({ color: 0xffc060 }));
  circle.rotation.x = Math.PI / 2; circle.position.y = 0.08;
  beacon.add(beam, circle); beacon.visible = false;
  scene.add(beacon);

  // ring under your own hero
  const marker = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffd060 }));
  marker.rotation.x = Math.PI / 2;
  scene.add(marker);

  // ---------- things the physics core moves ----------
  const glowing = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const solid = (color, glow = 0.3) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.5 });
  const obstacles = Array(24).fill(null);
  const OBSTACLE = [["Rock_Medium_2", 0.62], ["pillar", 1.0], ["crystal", 1.05]];
  const shapes = {
    arrow: () => { const g = new THREE.Group(); const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), solid(0xf0d8a0)); shaft.rotation.z = Math.PI / 2; const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 8), solid(0xffc050, 1.2)); tip.rotation.z = -Math.PI / 2; tip.position.x = 0.52; const trail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 1.4, 6, 1, true), glowing(0xffd890, 0.45)); trail.rotation.z = Math.PI / 2; trail.position.x = -1.0; g.add(shaft, tip, trail); return g; },
    orb: (color, r) => () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), solid(color, 2.2)), new THREE.Mesh(new THREE.SphereGeometry(r * 1.8, 16, 12), glowing(color, 0.3))); const tail = new THREE.Mesh(new THREE.ConeGeometry(r * 1.1, r * 7, 10, 1, true), glowing(color, 0.4)); tail.rotation.z = Math.PI / 2; tail.position.x = -r * 4; g.add(tail); return g; },
    knife: () => { const g = new THREE.Group(); const k = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 4), solid(0x7dff6a, 1)); k.rotation.z = -Math.PI / 2; g.add(k); return g; },
  };
  const makers = [shapes.arrow, shapes.orb(0x8fb4ff, 0.16), shapes.orb(0xff7a1e, 0.22), shapes.knife, shapes.orb(0xc060ff, 0.2)];
  const projectiles = Array.from({ length: 32 }, () => ({ kind: -1, node: null }));
  const zoneMarks = Array.from({ length: 8 }, () => ({ on: false, age: 0, edge: flat(edge, 0xffffff, 0.9), fill: flat(fill, 0xffffff, 0.18), rock: null }));
  const meteorMesh = () => { const g = new THREE.Group(); const stone = library.Rock_Medium_1.clone(true); stone.scale.setScalar(0.7); g.add(stone, new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), glowing(0xff6a1e, 0.45))); const tail = new THREE.Mesh(new THREE.ConeGeometry(1.2, 6, 14, 1, true), glowing(0xff9030, 0.35)); tail.position.y = 3.2; g.add(tail); scene.add(g); return g; };
  const dropMeshes = Array.from({ length: 16 }, () => {
    const g = new THREE.Group(), looks = [0xff4a6a, 0xff8a1e, 0x6affb0, 0x6ac8ff].map((color, k) => {
      const m = new THREE.Mesh(k === 0 ? new THREE.SphereGeometry(0.24, 14, 10) : k === 1 ? new THREE.OctahedronGeometry(0.32) : k === 2 ? new THREE.ConeGeometry(0.22, 0.5, 5) : new THREE.IcosahedronGeometry(0.28), solid(color, 1.4));
      g.add(m); return m;
    });
    for (const color of [0xf0f0f0, 0x4aa8ff, 0xc860ff]) {          // loot: a little chest in its rarity colour
      const box = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.32), solid(color, 0.9)), lid = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.46, 12, 1, false, 0, Math.PI), solid(color, 1.4));
      lid.rotation.z = Math.PI / 2; lid.position.y = 0.14; box.add(body, lid); box.material = body.material; g.add(box); looks.push(box);
    }
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 32), glowing(0xffffff, 0.6)); halo.rotation.x = Math.PI / 2; halo.position.y = -0.55;
    g.add(halo); g.visible = false; scene.add(g);
    return { g, looks, halo };
  });
  const arcs = Array.from({ length: 6 }, () => ({ mesh: flat(new THREE.RingGeometry(0.55, 1, 32, 1, -1.2, 2.4), 0xffffff, 1), time: 0 }));
  let arcNext = 0;
  const blasts = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), glowing(0xffa040, 0.7)); m.visible = false; scene.add(m); return { mesh: m, time: 0, radius: 1 }; });
  let blastNext = 0;

  // sparks, shards and dust: positions come from the C++ particle physics
  const MAXP = 6000, dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage));
  dustGeometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ size: 0.11, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
  dust.frustumCulled = false;
  scene.add(dust);
  const DUST = [0xffb347, 0xa8ffb0, 0xc96a4a, 0xc9a0ff, 0xc99a78].map((c) => new THREE.Color(c));

  // first person: your own arms and weapon, carried with the camera
  scene.add(camera);
  const views = HEROES.map((name) => {
    const holder = new THREE.Group();
    const poses = ["a", "b"].map((p) => { const m = library[`${name}_${p}`].clone(true); ["body", "legL", "legR"].forEach((n) => { const l = m.getObjectByName(n); if (l) l.visible = false; }); holder.add(m); return m; });
    holder.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false; });
    holder.rotation.y = Math.PI / 2; holder.position.set(0.1, -1.36, -0.22); holder.scale.setScalar(0.74); holder.visible = false;
    camera.add(holder);
    return { holder, poses };
  });

  // ---------- state ----------
  const world = { view: "third", me: 0, yaw: 0, action: false, shake: 0, width: 1, height: 1, heroes, foes };
  const goal = V(0, 0, 0), wagonAt = V(-3, 0, 5), camPos = V(1, 3, 6), camLook = V(0, 1, -4);
  let snapNow = true, marching = true, travelling = false, fighting = false;

  const moveTo = (a, x, z, fx, fz) => {
    a.target.set(x, 0, z); a.face = Math.atan2(-fz, fx);
    if (!a.placed || a.home.distanceTo(a.target) > 5) { a.home.copy(a.target); a.yaw = a.face; a.placed = true; }
  };
  // Take a decoded snapshot from the C++ core (local or from the server).
  world.people = () => people.filter((p) => wild.visible && p.root.visible);
  world.near = () => { const me = heroes[world.me].home; const d = (q) => Math.hypot(q.x - me.x, q.z - me.z) - (q.mark.visible ? 2 : 0), p = people.filter((q) => Math.hypot(q.x - me.x, q.z - me.z) < 3.4).sort((a, b) => d(a) - d(b))[0]; return p && wild.visible ? p.spec.name : null; };
  world.gate = () => { const me = heroes[world.me].home; return wild.visible ? map.gates.findIndex(([, x, z]) => Math.hypot(x - me.x, z - me.z) < 3) : -1; };
  world.giver = (name) => people.forEach((p) => (p.mark.visible = p.spec.name === name));
  world.flyover = (seconds) => { flying = seconds; };
  world.flying = () => flying > 0;
  world.night = (on) => { ending = on; };
  world.update = (s, names) => {
    travelling = s.state === 1; fighting = s.state === 2; marching = s.state === 0;
    wild.visible = !!s.open; corridor.visible = !s.open;
    s.heroes.forEach((h, i) => {
      if (heroes[i].kind !== h.type) {                        // someone picked another hero
        scene.remove(heroes[i].root);
        heroes[i] = Object.assign(actor(HEROES[h.type]), { kind: h.type });
      }
      const a = heroes[i];
      moveTo(a, h.x, h.z, h.fx, h.fz);
      a.alive = h.hp > 0; a.moving = h.moving; a.combo = h.combo; a.running = h.run && h.moving; a.rolling = !!h.safe; rearm(a, h.gear[0]);
      if (h.swing > 0 && a.act === 0 && !a.swinging) a.act = 0.35;
      a.swinging = h.swing > 0;
    });
    s.foes.forEach((f, i) => {
      const key = f.on ? names[f.type] + f.id : "";
      if (foes[i] && foes[i].key !== key) { scene.remove(foes[i].root); foes[i] = null; }
      if (f.on && !foes[i]) {
        foes[i] = actor({ jackal: "Imp", bandit: "Puglin", wolf: "Wolf", golem: "Golem", troll: "Troll", knight: "Defender" }[names[f.type]] || names[f.type], names[f.type] === "boss" ? 1.35 : 1);
        foes[i].key = key; foes[i].alive = f.hp > 0; foes[i].dead = f.hp > 0 ? 0 : 1;
      }
      if (foes[i]) { moveTo(foes[i], f.x, f.z, f.fx, f.fz); foes[i].alive = f.hp > 0; }
      const w = warnings[i], show = fighting && f.on && f.hp > 0 && f.windup > 0;
      w.edge.visible = w.fill.visible = show;
      if (show) {
        w.edge.position.set(f.ax, 0.07, f.az); w.fill.position.set(f.ax, 0.06, f.az);
        w.edge.scale.setScalar(f.radius); w.fill.scale.setScalar(Math.max(0.05, f.radius * (1 - f.windup / f.total)));
      }
    });
    s.obstacles.forEach((o, i) => {
      const key = o.r ? `${o.kind}:${o.x}:${o.z}` : "";
      if (obstacles[i] && obstacles[i].key !== key) { scene.remove(obstacles[i].node); obstacles[i] = null; }
      if (key && !obstacles[i]) {
        const [name, scale] = OBSTACLE[o.kind], node = library[name].clone(true);
        node.position.set(o.x, 0, o.z); node.scale.setScalar(o.r * scale); node.rotation.y = o.x * 3;
        scene.add(node); obstacles[i] = { key, node };
      }
    });
    s.shots.forEach((q, i) => {
      const p = projectiles[i];
      if (q.on && p.kind !== q.kind) { if (p.node) scene.remove(p.node); p.kind = q.kind; p.node = makers[q.kind](); scene.add(p.node); p.node.position.set(q.x, 1.2, q.z); p.fresh = true; }
      if (!p.node) return;
      if (q.on && !p.node.visible) p.fresh = true;
      p.node.visible = !!q.on; p.x = q.x; p.z = q.z; p.vx = q.vx; p.vz = q.vz;
      if (q.on) { p.node.rotation.y = Math.atan2(-q.vz, q.vx); if (p.fresh) { p.node.position.set(q.x, 1.2, q.z); p.fresh = false; } }
    });
    s.zones.forEach((q, i) => {
      const z = zoneMarks[i], on = !!q.on && fighting;
      if (on && !z.on) { z.age = 0; z.kind = q.kind; z.r = q.r; }
      if (!on && z.on && z.kind === 1) world.blast(z.edge.position.x, z.edge.position.z, z.r, 0xff7a1e);
      z.on = on;
      z.edge.visible = z.fill.visible = on;
      if (on) {
        const color = [0xffd070, 0xff8a30, 0xd38cff, 0xffc060][q.kind];
        for (const [m, y] of [[z.edge, 0.09], [z.fill, 0.08]]) { m.position.set(q.x, y, q.z); m.scale.setScalar(q.r); m.material.color.set(color); }
        if (q.kind === 1 && !z.rock) z.rock = meteorMesh();
      }
      if (z.rock) z.rock.visible = on && q.kind === 1;
    });
    drops = s.drops;
    chests.forEach((c, i) => { const open = !!(s.chests >> i & 1); if (open === c.open) return; c.open = open; c.coins.visible = open; c.light.visible = !open; if (open) { magic.pillar(c.g.position.x, c.g.position.z, 1, 0xffd060, 1.4); magic.star(c.g.position.x, 1, c.g.position.z, 4, 0xffe080, 0.5); } });
    rivalAt = s.heroes[world.me].duel;
    wagonAt.set(s.wagonX, 0, s.wagonZ);
    goal.set(s.goalX, 0, s.goalZ);
    beacon.visible = travelling; beacon.position.copy(goal);
    world.goal = goal;
  };
  let drops = [], rivalAt = -1;
  const magic = createMagic(scene);
  world.magic = magic;
  const rivalMark = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff3a2a })); rivalMark.rotation.x = Math.PI / 2; rivalMark.visible = false; scene.add(rivalMark);
  world.blast = (x, z, radius, color) => {
    const b = blasts[blastNext++ % blasts.length];
    b.mesh.position.set(x, 0.3, z); b.mesh.material.color.set(color); b.radius = radius; b.time = 0.45; b.mesh.visible = true;
    magic.wave(x, z, radius * 1.25, color); magic.star(x, 1, z, radius * 2.2, color, 0.25);
    spell.color.set(color); spell.position.set(x, 2, z); spell.intensity = 60;
  };
  world.slash = (a, color) => {                              // the arc a blade cuts through the air
    magic.slash(a.home.x + Math.cos(a.yaw) * 0.5, a.home.z - Math.sin(a.yaw) * 0.5, a.face, (a.combo === 3 ? 3.1 : 2.3) * a.size, color, a.combo || 1);
  };
  world.dust = (data, n) => {
    const p = dustGeometry.attributes.position, c = dustGeometry.attributes.color;
    for (let i = 0; i < n; i++) {
      p.setXYZ(i, data[5 * i], data[5 * i + 1], data[5 * i + 2]);
      const color = DUST[data[5 * i + 4]];
      c.setXYZ(i, color.r, color.g, color.b);
    }
    dustGeometry.setDrawRange(0, n);
    p.needsUpdate = c.needsUpdate = true;
  };
  world.restart = () => { snapNow = true; world.yaw = 0; heroes.forEach((h) => { h.placed = false; h.dead = 0; h.act = h.hit = 0; }); foes.forEach((f, i) => { if (f) scene.remove(f.root); foes[i] = null; }); };
  world.ring = (x, z, radius, color) => {
    const r = rings[ringNext++ % rings.length];
    r.mesh.position.set(x, 0.1, z); r.mesh.material.color.set(color); r.radius = radius; r.time = 0.5; r.mesh.visible = true;
  };
  world.tracer = (from, to, color) => {
    const t = tracers[tracerNext++ % tracers.length], a = from.home.clone().setY(1.35), b = to.home.clone().setY(1.1 * to.size);
    t.mesh.position.copy(a).add(b).multiplyScalar(0.5);
    t.mesh.scale.y = a.distanceTo(b);
    t.mesh.quaternion.setFromUnitVectors(V(0, 1, 0), b.sub(a).normalize());
    t.mesh.material.color.set(color); t.time = 0.14; t.mesh.visible = true;
  };
  world.flash = (at, color) => { spell.color.set(color); spell.position.set(at.x, 1.8, at.z); spell.intensity = 40; };

  function aim(dt, time) {
    const me = heroes[world.me], p = me.home, pos = V(0, 0, 0), target = V(0, 0, 0);
    const fx = -Math.sin(world.yaw), fz = -Math.cos(world.yaw);
    const first = world.view === "first" && world.action && me.alive;
    let fov = 58;
    if (first) {
      fov = 70;
      pos.set(p.x + fx * 0.3, 1.78, p.z + fz * 0.3);
      target.set(pos.x + fx * 6, 1.35, pos.z + fz * 6);
    } else if (marching) {
      pos.set(p.x + 1.6 + Math.sin(time * 0.2) * 0.5, 2.6, p.z + 5.2); target.set(p.x - 0.4, 1.3, p.z - 3);
    } else if (world.view === "top") {
      pos.set(p.x - fx * 7, 8.8, p.z - fz * 7); target.set(p.x + fx * 2.5, 0, p.z + fz * 2.5);
    } else {
      const wide = Math.max(0, camera.aspect - 1);            // landscape screens: a little higher, same angle
      pos.set(p.x - fx * (4.9 + wide * 0.5), 3.35 + wide * 0.35, p.z - fz * (4.9 + wide * 0.5)); target.set(p.x + fx * 4, 0.95, p.z + fz * 4);
    }
    { const up = ground(p.x, p.z); pos.y += up; target.y += up; }
    if (wild.visible && !first) {                            // come closer rather than look from inside a wall
      let t = 1;
      const inside = (s) => map.solids.some(([a, b, r]) => (p.x + (pos.x - p.x) * s - a) ** 2 + (p.z + (pos.z - p.z) * s - b) ** 2 < r * r);
      while (t > 0.3 && inside(t)) t -= 0.1;
      pos.x = p.x + (pos.x - p.x) * t; pos.z = p.z + (pos.z - p.z) * t; pos.y += (1 - t) * 1.6;
    }
    if (flying > 0) {
      flying -= dt;
      const u = 1 - flying / 11, ease = (a) => a * a * (3 - 2 * a);
      const way = u < 0.45 ? [[-26, 30, -92], [20, 15, -104], [0, 8, -150], [0, 6, -160], u / 0.45] : u < 0.75 ? [[-48, 24, 46], [30, 20, 48], [-4, 2, 6], [2, 2, 4], (u - 0.45) / 0.3] : [[30, 20, 48], [pos.x, pos.y, pos.z], [2, 2, 4], [target.x, target.y, target.z], (u - 0.75) / 0.25];
      const w = ease(Math.max(0, Math.min(1, way[4])));
      camPos.set(...way[0]).lerp(V(...way[1]), w); camLook.set(...way[2]).lerp(V(...way[3]), w);
      camera.position.copy(camPos); camera.lookAt(camLook);
      return false;
    }
    const k = snapNow ? 1 : damp(dt, 9);
    snapNow = false;
    camPos.lerp(pos, k); camLook.lerp(target, k);
    camera.position.copy(camPos);
    if (world.shake > 0.01) camera.position.add(V((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake, 0));
    camera.lookAt(camLook);
    world.shake *= Math.pow(0.004, dt);
    if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * damp(dt, 8); camera.updateProjectionMatrix(); }
    return first;
  }


  world.resize = (w, h) => {
    if (w === world.width && h === world.height) return;
    world.width = w; world.height = h;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  // weak phone: keep the game smooth by dropping the glow and the shadows
  let lite = false;
  // rock from three sides: the picture is laid on by world position, so no stretching, whatever the shape;
  // the surface itself is pushed in and out by noise (displacement)
  const rocky = (material, tint, size, push) => {
    if (material.userData.rocky) return; material.userData.rocky = true; material.map = null; material.color.set(tint); material.roughness = 0.95; material.flatShading = false; material.emissiveIntensity = 0;
    material.customProgramCacheKey = () => `rock${size}|${push}`;
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { rockMap: { value: maps.g_rock }, rockNormal: { value: maps.g_rock_n } });
      s.vertexShader = `varying vec3 vRock, vRockN; ${NOISE}\n` + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        { vec3 k = position * ${(0.9 / size).toFixed(2)}; float lump = ns(k.xy + k.z * 1.7) + ns(k.yz * 1.9 + 4.) * .5 - .75; transformed += normalize(position + vec3(.001)) * lump * ${push.toFixed(2)}; }
        #ifdef USE_INSTANCING
          vec4 rw = modelMatrix * instanceMatrix * vec4(transformed, 1.); vRockN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 rw = modelMatrix * vec4(transformed, 1.); vRockN = normalize(mat3(modelMatrix) * normal);
        #endif
        vRock = rw.xyz / ${size.toFixed(1)};`);
      s.fragmentShader = "varying vec3 vRock, vRockN; uniform sampler2D rockMap, rockNormal; vec3 triW; float wet = 0.;\n" + NOISE + "\n" + s.fragmentShader
        .replace("#include <map_fragment>", "triW = pow(abs(normalize(vRockN)), vec3(4.)); triW /= triW.x + triW.y + triW.z; diffuseColor.rgb *= texture2D(rockMap, vRock.zy).rgb * triW.x + texture2D(rockMap, vRock.xz).rgb * triW.y + texture2D(rockMap, vRock.xy).rgb * triW.z; { vec2 g_ = vRock.xz * " + size.toFixed(1) + "; float damp = smoothstep(17., 8., distance(g_, vec2(-60., -31.))), moss = smoothstep(.25, .75, vRockN.y + fb(g_ * 1.3 + vRock.y * 2.) * .9 - .35) * damp; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13,.19,.045) * (.6 + .8 * ns(g_ * 9.)), moss * .85); vec2 fall_ = vec2(FALLX, FALLZ); float edge_ = abs(g_.x - fall_.x) + (fb(vRock.xy * 6.) - .5) * 1.8; wet = smoothstep(3.2, 1.2, edge_) * smoothstep(5., 3., abs(g_.y - fall_.y)); wet = max(wet, smoothstep(5.5, 3., distance(g_, fall_)) * smoothstep(.9, .2, vRock.y * SIZE_)); diffuseColor.rgb *= mix(vec3(1.), vec3(.42,.45,.47), wet); }".replace("FALLX", (map.falls?.[0] ?? 999).toFixed(1)).replace("FALLZ", (map.falls?.[1] ?? 999).toFixed(1)).replace("SIZE_", size.toFixed(1)))
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .16, wet);")
        .replace("#include <normal_fragment_maps>", `{ vec3 gn = normalize(vRockN), a = texture2D(rockNormal, vRock.zy).xyz * 2. - 1., b = texture2D(rockNormal, vRock.xz).xyz * 2. - 1., c = texture2D(rockNormal, vRock.xy).xyz * 2. - 1.;
          vec3 bent = normalize(vec3(0., a.y, a.x) * triW.x + vec3(b.x, 0., b.y) * triW.y + vec3(c.x, c.y, 0.) * triW.z + gn * 1.1); normal = normalize((viewMatrix * vec4(bent, 0.)).xyz) * faceDirection; }`);
    };
    material.needsUpdate = true;
  };
  for (const [name, tint, size, push] of [["cliff1", 0xf0d0b4, 3.2, 0.25], ["cliff2", 0xf0d0b4, 3.2, 0.25], ["Rock_Medium_1", 0xffe0c4, 1.8, 0.06], ["Rock_Medium_2", 0xffe0c4, 1.8, 0.06], ["Rock_Medium_3", 0xffe0c4, 1.8, 0.06], ["savanna_rock", 0xffe6cc, 2.6, 0.12], ["cliff_rock", 0xffe6cc, 4.0, 0.4], ["rock", 0xffe0c4, 1.6, 0.05]]) library[name]?.traverse((o) => { if (o.isMesh) rocky(o.material, tint, size, push); });
  for (const m of boulders) rocky(m, 0xffe2c8, 2.2, 0);
  const thin = [[["tropic", "bush", "reeds", "baobab", "acacia", "umbrella_tree"], 0x9ad040, 0.42], [["tent_red", "tent_green", "banner"], 0xff9a50, 0.45], [["crystals"], 0xc0a0ff, 0.3]];
  for (const [names, tint, strength] of thin)
    for (const name of names) library[name]?.traverse((o) => { if (o.isMesh) fx.translucent(o.material, tint, strength); });
  for (const rig of Object.values(rigs)) rig.scene.traverse((o) => { if (o.isSkinnedMesh) fx.translucent(o.material, 0xff7a50, 0.12); });
  const town = buildTown(map, { plaster: maps.g_wall, plasterNormal: maps.g_wall_n, grow: (o) => grow(core, o), plants: plantLooks(), wood: maps.g_wood, woodNormal: maps.g_wood_n, block: maps.g_block, blockNormal: maps.g_block_n, tile: maps.g_tile, tileNormal: maps.g_tile_n, rough: { plaster: maps.g_wall_r, block: maps.g_block_r, tile: maps.g_tile_r, wood: maps.g_wood_r } });
  wild.add(town);
  for (const m of town.userData.cloths) fx.translucent(m, 0xffd090, 0.6);                       // the sun comes through the cloth
  // lantern light: a warm pool under every lamp, and two real lights that move to the lamps nearest to you
  const lamps = town.userData.lamps, near2 = [0, 1].map(() => { const l = new THREE.PointLight(0xff9a44, 0, 9, 1.7); scene.add(l); return l; });
  {
    const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), f = g.createRadialGradient(32, 32, 2, 32, 32, 32); f.addColorStop(0, "rgba(255,255,255,1)"); f.addColorStop(0.4, "rgba(255,255,255,.35)"); f.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    const map_ = new THREE.CanvasTexture(c), lay = (geo, opacity) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: map_, color: 0xff9a3c, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), lamps.length); m.frustumCulled = false; wild.add(m); lampGlow.push(m); return m; }, d = new THREE.Object3D();
    const pool = lay(new THREE.PlaneGeometry(5.5, 5.5).rotateX(-Math.PI / 2), 0.16);
    lamps.forEach((p, i) => { d.position.set(p.x, 0.055, p.z); d.updateMatrix(); pool.setMatrixAt(i, d.matrix); });
  }
  // shafts of light: thin sheets along the sun's direction, always turned to the camera, with dust drifting through
  {
    const from = []; for (const [x, z, y, w, l] of [[-7, -9, 9, 1.6, 15], [-2, -10, 9.5, 1.0, 15], [5, 5, 9, 1.8, 15], [0, 7, 9.5, 1.1, 15], [-6, 20, 9, 1.5, 15], [3, 21, 9, 1.0, 15], [6, 33, 9, 1.7, 15], [-3, 35, 9, 1.1, 15], [-12, -160, 12, 1.8, 20], [-5, -164, 12, 1.4, 20], [8, -172, 12, 2.0, 20], [16, -166, 12, 1.4, 20], [-62, -34, 10, 2.0, 16], [-55, -24, 10, 1.4, 16]]) from.push([x, y, z, w, l]);
    const g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(1, 1); g.index = base.index; g.setAttribute("position", base.attributes.position); g.setAttribute("uv", base.attributes.uv);
    g.setAttribute("from", new THREE.InstancedBufferAttribute(new Float32Array(from.flatMap(([x, y, z]) => [x, y, z])), 3)); g.setAttribute("dim", new THREE.InstancedBufferAttribute(new Float32Array(from.flatMap(([, , , w, l]) => [w, l])), 2)); g.instanceCount = from.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { sun: skyUniforms.sun, night: skyUniforms.night, time: blown_ },
      vertexShader: "attribute vec3 from; attribute vec2 dim; uniform vec3 sun; varying vec2 u; varying vec3 w; varying float far; void main(){ u = uv; vec3 mid = from - sun * dim.y * (1. - uv.y); vec3 side = normalize(cross(sun, cameraPosition - mid)); w = mid + side * (uv.x - .5) * dim.x; far = distance(cameraPosition, w); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }",
      fragmentShader: `varying vec2 u; varying vec3 w; varying float far; uniform float night, time; ${NOISE}
        void main(){ float a = smoothstep(0., .5, u.x) * smoothstep(1., .5, u.x), dust = .55 + .9 * fb(w.xy * .7 + vec2(time * .05, -time * .03) + w.z);
          gl_FragColor = vec4(vec3(1.,.80,.52), a * dust * .17 * smoothstep(1., .75, u.y) * smoothstep(0., 1.2, w.y) * smoothstep(2., 7., far) * smoothstep(60., 35., far) * (1. - night));
          #include <colorspace_fragment>
        }` }));
    m.frustumCulled = false; m.renderOrder = 3; m.visible = true; wild.add(m); shafts = m;
  }

  // everything built of stone, wood or sand gets relief; people and monsters keep their own look
  scene.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || !o.material.map || o.material.normalMap || o.material.transparent || !o.material.isMeshStandardMaterial) return;
    fx.relief(o.material, 4);
  });
  // a slow phone loses the heavy effects first, and shadows and glow only if that was not enough
  world.lite = () => {
    if (!world.saving) { world.saving = 1; for (const k of ["gtao", "mirror", "rays", "blur", "soft"]) fx.set(k, false); renderer.setPixelRatio(1.1); composer.setPixelRatio(1.1); return; }
    if (lite) return;
    lite = true; renderer.shadowMap.enabled = false; sun.castShadow = false; renderer.setPixelRatio(1); composer.setPixelRatio(1); composer.passes.find((q) => q instanceof UnrealBloomPass).enabled = false;
    fx.set("normal", false); fx.set("rough", false); fx.set("lamps", false);
  };
  world.effects = EFFECTS;
  if (!matchMedia("(pointer: coarse)").matches) fx.set("gtao", true);                       // a computer can afford it; phones may switch it on
  world.fx = fx;
  world.project = (p) => {
    const v = p.clone().project(camera);
    return { x: (v.x + 1) / 2 * world.width, y: (1 - v.y) / 2 * world.height, seen: v.z < 1 };
  };
  world.render = (dt, time, day) => {
    const self = heroes[world.me].home;
    if (wild.visible) { life(dt, time, self); schools[0].visible = Math.hypot(self.x + 61, self.z + 28) < 34; schools[1].visible = Math.hypot(self.x, self.z + 3) < 22; for (const s of schools) if (s.visible) s.swim(time); lanternLight(self, time); blow.value = blown_.value = time; for (const g of gateLights) if (Math.hypot(g.x - self.x, g.z - self.z) < 40 && time > (g.next || 0)) { g.next = time + 2.6; magic.circle(g.x, g.z, 1.7, 0x58c8ff, 2.8); magic.pillar(g.x, g.z, 1.2, 0x3a9cff, 2.6); } }
    sunset(dt);
    horizon.position.z = wild.visible ? camera.position.z - 20 : 0; horizon.position.x = wild.visible ? camera.position.x : 0;
    heroes.forEach((h) => pose(h, dt, time));
    foes.forEach((f) => { if (!f) return; const near = !wild.visible || Math.hypot(f.target.x - self.x, f.target.z - self.z) < (lite ? 36 : 46) || flying > 0; f.root.visible = near; if (near) pose(f, dt, time); });
    magic.update(dt);
    const inside = aim(dt, time), me = heroes[world.me];
    for (const c of chests) if (!c.open) c.light.material.opacity = 0.06 + Math.sin(time * 3 + c.g.position.x) * 0.035;
    const rival = heroes[rivalAt]; rivalMark.visible = !!rival && rival.alive; if (rival) rivalMark.position.set(rival.home.x, 0.09 + ground(rival.home.x, rival.home.z), rival.home.z);
    heroes.forEach((h, i) => (h.root.visible = !(inside && i === world.me)));
    views.forEach((v, i) => {
      v.holder.visible = inside && i === me.kind;
      if (!v.holder.visible) return;
      const acting = me.act > 0;
      v.poses[0].visible = !acting; v.poses[1].visible = acting;
      v.holder.position.y = -1.36 + Math.sin(time * 10) * 0.035 * me.walk;
    });
    marker.visible = world.action && !inside && me.alive;
    marker.position.set(me.home.x, 0.08 + ground(me.home.x, me.home.z), me.home.z);
    wagon.position.lerp(wagonAt, damp(dt, 5));
    for (const p of projectiles) if (p.node?.visible) { p.x += p.vx * dt; p.z += p.vz * dt; p.node.position.x += (p.x - p.node.position.x) * damp(dt, 30); p.node.position.z += (p.z - p.node.position.z) * damp(dt, 30); }
    for (const z of zoneMarks) if (z.on) {
      z.age += dt; z.fill.material.opacity = 0.14 + Math.sin(time * 14) * 0.08;
      if (z.rock?.visible) { const k = Math.max(0, 1 - z.age); z.rock.position.set(z.edge.position.x - k * 7, 0.6 + k * 14, z.edge.position.z - k * 4); z.rock.rotation.z = -k * 0.45; z.rock.children[0].rotation.x += dt * 6; }
    }
    dropMeshes.forEach((d, i) => {
      const q = drops[i];
      d.g.visible = !!q?.on;
      if (!q?.on) return;
      d.g.position.set(q.x, 0.65 + Math.sin(time * 3 + i) * 0.12, q.z); d.g.rotation.y = time * 2;
      const look = q.kind < 10 ? q.kind : 4 + (world.rarity?.[q.kind - 10] || 0);
      d.looks.forEach((m, k) => (m.visible = k === look)); d.halo.material.color.copy(d.looks[look].material.color);
    });
    for (const q of arcs) if (q.mesh.visible) { q.time -= dt; q.mesh.rotation.z += dt * 7; q.mesh.material.opacity = Math.max(0, q.time * 4); q.mesh.visible = q.time > 0; }
    for (const b of blasts) if (b.mesh.visible) { b.time -= dt; b.mesh.scale.setScalar(b.radius * (1.05 - b.time * 1.5)); b.mesh.material.opacity = Math.max(0, b.time * 1.5); b.mesh.visible = b.time > 0; }
    for (const r of rings) if (r.mesh.visible) { r.time -= dt; r.mesh.scale.setScalar(r.radius * (1 - r.time)); r.mesh.material.opacity = Math.max(0, r.time * 2); r.mesh.visible = r.time > 0; }
    for (const t of tracers) if (t.mesh.visible) { t.time -= dt; t.mesh.material.opacity = Math.max(0, t.time * 7); t.mesh.visible = t.time > 0; }
    const curse = day >= 6 ? 1 : Math.max(0, day - 3) * 0.2;
    skyUniforms.curse.value += (curse - skyUniforms.curse.value) * damp(dt, 1);
    scene.fog.color.setRGB(0.70 * (1 - dusk) + 0.01, 0.52 * (1 - dusk) - skyUniforms.curse.value * 0.28 * (1 - dusk) + 0.012, 0.40 * (1 - dusk) - skyUniforms.curse.value * 0.2 * (1 - dusk) + 0.03); skyUniforms.time.value = time;
    wind.position.set(me.home.x, 0, me.home.z);
    for (let i = 0; i < BLOWN; i++) { let x = blown[i * 3] + dt * (5 + (i % 7)); if (x > 30) x -= 60; blown[i * 3] = x; blown[i * 3 + 1] += Math.sin(time * 3 + i) * dt * 0.25; }
    blownGeometry.attributes.position.needsUpdate = true;
    sky.position.copy(camera.position);
    horizon.position.set(me.home.x * 0.5, 0, me.home.z);
    { // the shadow picture moves in whole pixels, so edges do not crawl
      const cell = 46 / sun.shadow.mapSize.x, a = me.home.dot(sideways), b = me.home.dot(upward);
      sun.target.position.copy(me.home).addScaledVector(sideways, Math.round(a / cell) * cell - a).addScaledVector(upward, Math.round(b / cell) * cell - b); sun.position.copy(sun.target.position).addScaledVector(SUN, 45); }
    rim.position.set(me.home.x - 10, 6, me.home.z + 4); rim.target.position.copy(me.home);
    beacon.rotation.y = time; circle.scale.setScalar(1 + Math.sin(time * 4) * 0.08);
    lantern.intensity = 13 + Math.sin(time * 13) * 1.5;
    spell.intensity *= Math.pow(0.01, dt);
    renderer.info.autoReset = false; renderer.info.reset();
    const feet = [];
    for (const h of heroes) if (h.root.visible && h.alive) feet.push(h.root.position);
    for (const f of foes) if (f && f.root.visible && f.alive) feet.push(f.root.position);
    for (const p of people) if (wild.visible && p.root.visible) feet.push(p.root.position);
    camera.updateMatrixWorld();
    fx.update(dt, time, { focus: me.home, people: feet, open: wild.visible, dusk, still: flying > 0 });
    composer.render();
    world.stats = renderer.info.render;
  };
  return world;
}
