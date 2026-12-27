// Steps 2-12 of the graphics plan. Every effect can be switched on and off while the game runs.
import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

export const SUN = new THREE.Vector3(0.62, 0.40, -0.68).normalize();   // where the sun stands in the sky

export const EFFECTS = [
  ["normal", "2 Normal maps"], ["rough", "3 Roughness maps"], ["ao", "4 Ambient occlusion"], ["hdri", "5 HDR sky light"],
  ["soft", "6 Soft shadows"], ["mirror", "7 Water reflection"], ["sss", "8 Light through leaves"], ["particles", "9 Particles"],
  ["rays", "10 God rays"], ["blur", "11 Motion blur"], ["grade", "12 Cinematic finish"], ["lamps", "13 Lantern light"], ["gtao", "14 GTAO (strong device)"],
];

export function createFX({ renderer, scene, camera, composer, core, sun, hemi, map }) {
  const on = Object.fromEntries(EFFECTS.map(([k]) => [k, k !== "gtao"]));                 // GTAO draws the whole scene again: off until asked for
  const bytes = (at, n) => new Uint8ClampedArray(core.memory.buffer, at, n).slice();
  function canvasTexture(at, w, h) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").putImageData(new ImageData(bytes(at, w * h * 4), w, h), 0, 0);
    return new THREE.CanvasTexture(c);
  }

  // ---------- 2 + 3: normal and roughness maps from a height map ----------
  const reliefs = new Map(), bumped = [];
  function make(w, h, strength, like, base, vary, glint) {
    const wrap = (at) => {
      const t = canvasTexture(at, w, h);
      t.wrapS = like.wrapS; t.wrapT = like.wrapT; t.flipY = like.flipY; t.anisotropy = 8; t.channel = like.channel;
      return t;
    };
    const normal = wrap(core.normal_map(w, h, Math.round(strength * 100), like.flipY ? -1 : 1));
    const rough = wrap(core.roughness_map(w, h, base, vary, glint));
    return { normal, rough };
  }
  function place(material, maps, like, bump = 1) {
    const fit = (t) => { const c = t.clone(); c.repeat.copy(like.repeat); c.offset.copy(like.offset); c.rotation = like.rotation; return c; };
    const entry = { material, normal: fit(maps.normal), rough: fit(maps.rough), plain: material.roughness };
    material.normalScale.setScalar(bump);
    bumped.push(entry); dress(entry);
  }
  function dress({ material, normal, rough, plain }) {
    material.normalMap = on.normal ? normal : null;
    material.roughnessMap = on.rough ? rough : null;
    material.roughness = on.rough ? 1 : plain;
    material.needsUpdate = true;
  }
  // height taken from the picture itself: dark joints and cracks sit low, light stones and planks stand out
  function relief(material, strength) {
    const like = material.map, image = like?.image;
    if (!image || !image.width) return;
    const key = `${like.source.uuid}|${strength}|${like.flipY}`;
    if (!reliefs.has(key)) {
      const w = Math.min(512, image.width), h = Math.min(512, image.height), c = document.createElement("canvas");
      c.width = w; c.height = h;
      const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(image, 0, 0, w, h);
      const px = g.getImageData(0, 0, w, h).data, height = new Float32Array(core.memory.buffer, core.height_buffer(), w * h);
      for (let i = 0; i < w * h; i++) height[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.6 + px[i * 4 + 2] * 0.1) / 255;
      reliefs.set(key, make(w, h, strength, like, 82, 55, 0));
    }
    place(material, reliefs.get(key), like);
  }
  // a normal map that came with its picture
  function given(material, normal, bump = 1) { material.normalScale.setScalar(bump); const entry = { material, normal, rough: null, plain: material.roughness }; bumped.push(entry); dress(entry); }
  let sandMaps = null;
  function sandRelief(material) {
    if (!sandMaps) { core.sand_height(512, 11); sandMaps = make(512, 512, 2.6, material.map, 92, 14, 3); }
    place(material, sandMaps, material.map, 0.9);
  }

  // ---------- 4: ambient occlusion on the ground, and contact shadows under feet ----------
  const AO = { x0: -92, z0: -200, step: 0.5, cols: 369, rows: 509 };
  const at = core.occlusion_map(AO.cols, AO.rows, AO.x0 * 100, AO.z0 * 100, AO.step * 100, 220);
  const aoTexture = canvasTexture(at, AO.cols, AO.rows);
  const aoPlane = new THREE.Mesh(new THREE.PlaneGeometry(AO.cols * AO.step, AO.rows * AO.step),
    new THREE.MeshBasicMaterial({ map: aoTexture, transparent: true, depthWrite: false }));
  aoPlane.rotation.x = -Math.PI / 2; aoPlane.position.set(AO.x0 + (AO.cols - 1) * AO.step / 2, 0.047, AO.z0 + (AO.rows - 1) * AO.step / 2);
  aoPlane.renderOrder = -1;
  const dot = document.createElement("canvas"); dot.width = dot.height = 64;
  { const g = dot.getContext("2d"), fade = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    fade.addColorStop(0, "rgba(0,0,0,.7)"); fade.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = fade; g.fillRect(0, 0, 64, 64); }
  const contacts = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false }), 48);
  contacts.frustumCulled = false; contacts.count = 0;
  scene.add(aoPlane, contacts);
  const dummy = new THREE.Object3D();
  function feet(list, open) {
    aoPlane.visible = on.ao && open;
    let n = 0;
    if (on.ao) for (const p of list) { if (n >= 48) break; dummy.position.set(p.x, 0.06, p.z); dummy.updateMatrix(); contacts.setMatrixAt(n++, dummy.matrix); }
    contacts.count = n; contacts.instanceMatrix.needsUpdate = true;
  }

  // ---------- 5: HDR sky: a sky picture with true brightness lights everything from all sides ----------
  const pmrem = new THREE.PMREMGenerator(renderer), skies = {};
  function skyLight(night) {
    const key = night ? 100 : 0;
    if (!skies[key]) {
      const at_ = core.sky_hdr(key), data = new Float32Array(core.memory.buffer, at_, 256 * 128 * 4);
      const half = new Uint16Array(data.length);
      for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(data[i], 60));
      const t = new THREE.DataTexture(half, 256, 128, THREE.RGBAFormat, THREE.HalfFloatType);
      t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
      skies[key] = pmrem.fromEquirectangular(t).texture;
      t.dispose();
    }
    return skies[key];
  }
  let lit = -1;
  function environment(dusk) {
    const state = on.hdri ? (dusk > 0.5 ? 2 : 1) : 0;
    if (state === lit) return;
    lit = state;
    scene.environment = state ? skyLight(state === 2) : null;
    scene.environmentIntensity = 0.7;
    hemi.intensity = state ? 0.55 : 1.3;                                   // the sky now does part of its job
  }

  // ---------- 6: soft shadows ----------
  function shadows() {
    const size = on.soft ? 2048 : 1024;
    sun.shadow.radius = on.soft ? 4 : 1;
    if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  }
  shadows();

  // ---------- 7: planar reflection: the water draws the world a second time, mirrored ----------
  const clock = { value: 0 }, mirrors = [];
  const addMirror = (m) => mirrors.push(m);
  // Only the closest pool mirrors the world, and only on every second frame: one extra picture, not three.
  let tick = 0;
  function water() {
    let best = null, least = Infinity;
    for (const m of mirrors) { const d = Math.hypot(camera.position.x - m.x, camera.position.z - m.z) - m.r; if (d < least) { least = d; best = m; } }
    tick++;
    for (const m of mirrors) { const near = on.mirror && m === best && least < 26; m.mirror.visible = near; m.flat.visible = !near; }
  }

  // ---------- 8: subsurface scattering: thin things glow when the sun is behind them ----------
  const glow = { sunView: { value: new THREE.Vector3() }, sssOn: { value: 1 } };
  const scattered = new WeakSet();
  function translucent(material, tint, strength) {
    if (scattered.has(material)) return;
    scattered.add(material);
    const before = material.onBeforeCompile, previous = material.customProgramCacheKey();
    const colour = new THREE.Color(tint).multiplyScalar(strength);
    material.onBeforeCompile = (shader, r) => {
      before.call(material, shader, r);
      Object.assign(shader.uniforms, glow, { sssColor: { value: colour } });
      shader.fragmentShader = `uniform vec3 sunView; uniform vec3 sssColor; uniform float sssOn;\n` +
        shader.fragmentShader.replace("#include <opaque_fragment>", `
          {
            vec3 toEye = normalize(vViewPosition);
            float behind = pow(max(dot(-toEye, sunView), 0.), 3.);          // looking into the sun
            float thin = 1. - abs(dot(normal, toEye));                      // edges are thinnest
            outgoingLight += sssOn * sssColor * (diffuseColor.rgb + 0.05) * (behind * 1.6 + thin * thin * 0.5 + 0.08);
          }
          #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `${previous}|sss|${colour.getHexString()}`;
    material.needsUpdate = true;
  }

  // ---------- 9: particles, moved entirely by the graphics chip ----------
  const swarm = new THREE.Group(); scene.add(swarm);
  const here = { value: new THREE.Vector3() };
  function cloud({ count, size, color, box, drift, height, at: home, additive = true, alpha = 0.8, rise = 0, arc = 0 }) {
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) seeds[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { time: clock, center: home ? { value: new THREE.Vector3(...home) } : here, box: { value: box }, drift: { value: new THREE.Vector3(...drift) },
        height: { value: height }, size: { value: size }, color: { value: new THREE.Color(color) }, alpha: { value: alpha }, rise: { value: rise }, arc: { value: arc }, follow: { value: home ? 0 : 1 } },
      vertexShader: `uniform float time, box, height, size, rise, arc, follow; uniform vec3 center, drift; varying float fade, vY, vS;
        void main(){
          vec3 s = position; float life = fract(s.y + time * rise);
          vec3 p;
          if (arc > 0.) {                                  // fountain: thrown up and out, pulled down again
            float a = s.x * 6.2831, v = 0.5 + s.z * 0.5; life = fract(s.y + time * 0.8);
            p = center + vec3(cos(a) * arc * v * life, height * 4. * v * life * (1. - life), sin(a) * arc * v * life);
          } else {
            vec3 base = vec3(s.x * box, 0., s.z * box) + drift * time;
            vec3 origin = follow > 0.5 ? center : vec3(0.);
            vec2 rel = mod(base.xz - origin.xz + box * .5, box) - box * .5;
            p = (follow > 0.5 ? vec3(center.x, 0., center.z) : center) + vec3(rel.x, life * height + 0.1, rel.y);
            p.x += sin(time * .9 + s.z * 30.) * .35; p.y += sin(time * 1.3 + s.x * 40.) * .15;
          }
          vec4 mv = viewMatrix * vec4(p, 1.);
          fade = sin(life * 3.14159) * smoothstep(0.6, 2.5, -mv.z) * (1. - smoothstep(30., 55., -mv.z));
          gl_PointSize = size * (300. / -mv.z) * (0.6 + s.x * 0.8);
          vY = p.y; vS = size * (0.6 + s.x * 0.8) * 1.4;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 color; uniform float alpha; varying float fade, vY, vS;
        void main(){ float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(color, alpha * fade * smoothstep(.5, .1, d) * smoothstep(0., vS * .6 + .02, vY + (.5 - gl_PointCoord.y) * vS));     // soft: melts into the ground instead of being cut by it
          #include <colorspace_fragment>
        }`,
    });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    points.userData.fixed = !!home;                        // tied to a place on the open map
    swarm.add(points);
  }
  cloud({ count: 350, size: 0.05, color: 0xffd9a0, box: 30, drift: [0.5, 0, 0.15], height: 5, alpha: 0.5 });                   // dust in the light
  cloud({ count: 46, size: 2.2, color: 0xe6bd8c, box: 44, drift: [2.6, 0, 0.9], height: 1.3, additive: false, alpha: 0.10 });   // veils of dust
  cloud({ count: 450, size: 0.09, color: 0xd89050, box: 36, drift: [4.5, 0, 1.6], height: 0.7, additive: false, alpha: 0.45 }); // sand on the wind
  cloud({ count: 90, size: 0.11, color: 0xb8ff6a, box: 34, drift: [0.12, 0, 0.1], height: 2.2, at: [-60, 0, -28], alpha: 1 }); // fireflies at the oasis
  cloud({ count: 140, size: 0.1, color: 0xff8a30, box: 34, drift: [0.3, 0, 0.1], height: 7, at: [0, 0, -168], rise: 0.14 });    // embers in the castle
  cloud({ count: 260, size: 0.08, color: 0xbfe8ff, box: 1, drift: [0, 0, 0], height: 1.7, at: [0, 0.75, -3], arc: 2.0, alpha: 0.55 }); // fountain

  // ---------- 10, 11, 12: one pass over the finished picture ----------
  const cinema = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, sunAt: { value: new THREE.Vector2(0.5, 0.6) }, rays: { value: 0 }, smear: { value: new THREE.Vector2() },
      zoom: { value: 0 }, grade: { value: 1 }, night: { value: 0 }, bars: { value: 0 }, time: clock },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 sunAt, smear; uniform float rays, zoom, grade, night, time, bars; varying vec2 vUv;
      float luma(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
      void main(){
        vec2 lens = (vUv - .5) * dot(vUv - .5, vUv - .5) * .010 * grade;                // glass splits colours a little towards the corners
        vec3 col = vec3(texture2D(tDiffuse, vUv + lens).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - lens).b);
        // 11: motion blur along the way the camera turns, and outward from the middle when running
        vec2 way = smear + (vUv - .5) * zoom;
        if (dot(way, way) > 1e-6) {
          for (int i = 1; i <= 7; i++) col += texture2D(tDiffuse, vUv - way * (float(i) / 7. - .5)).rgb;
          col /= 8.;
        }
        // 10: volumetric light: walk towards the sun and add up the bright sky seen on the way
        if (rays > 0.) {
          vec2 step_ = (sunAt - vUv) / 28. * .9; vec2 p = vUv; float sum = 0., weight = 1.;
          float jitter = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453); p += step_ * jitter;
          for (int i = 0; i < 28; i++) {
            float near = 1. - smoothstep(0., .5, distance(p, sunAt));
            sum += smoothstep(.90, 1., luma(texture2D(tDiffuse, p).rgb)) * near * weight;
            p += step_; weight *= .95;
          }
          col += vec3(1., .72, .4) * sum * .042 * rays;
        }
        // 12: colour grade: cool shadows, warm lights, more contrast, darker corners, film grain
        if (grade > 0.) {
          col = min(col, vec3(1.)); float l = luma(col);
          col *= mix(mix(vec3(.94, .97, 1.08), vec3(1.04, 1.0, .95), smoothstep(.1, .75, l)), vec3(.92, .97, 1.1), night);
          col = mix(vec3(luma(col)), col, 1.02);
          col = mix(col, col * col * (3. - 2. * col), .28);
          vec2 v = vUv - .5; col *= 1. - dot(v, v) * .55;
          col += (fract(sin(dot(vUv + fract(time), vec2(41.3, 289.1))) * 9871.7) - .5) * .022;
        }
        col *= step(bars, vUv.y) * step(vUv.y, 1. - bars);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  cinema.uniforms.time = clock;
  composer.addPass(cinema);
  // ---------- 14: ground-truth ambient occlusion: how much of the sky each point can really see ----------
  const DEPTH = `uniform sampler2D tDepth; uniform mat4 unproject; uniform vec2 size; varying vec2 vUv;
      vec3 eye(vec2 u){ float z = texture2D(tDepth, u).r; vec4 p = unproject * vec4(vec3(u, z) * 2. - 1., 1.); return p.xyz / p.w; }`;
  const passUniforms = () => ({ tDiffuse: { value: null }, tDepth: { value: null }, unproject: { value: camera.projectionMatrixInverse }, tShade: { value: null }, size: { value: new THREE.Vector2(1, 1) }, reach: { value: 1 } });
  const screenQuad = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }";
  let gtao = null;
  function occlusion() {
    if (!gtao && on.gtao) {
      const look = new ShaderPass({ uniforms: passUniforms(), vertexShader: screenQuad, fragmentShader: `uniform sampler2D tDiffuse; uniform float reach; ${DEPTH}
        void main(){                                                // three slices through the view; in each, how high does the scene rise on both sides?
          vec4 col = texture2D(tDiffuse, vUv); float raw = texture2D(tDepth, vUv).r; if (raw >= .99999) { gl_FragColor = vec4(1.); return; }
          vec3 P = eye(vUv), V = normalize(-P); vec2 e = 1. / size;
          vec3 l = P - eye(vUv - vec2(e.x, 0.)), r = eye(vUv + vec2(e.x, 0.)) - P, d = P - eye(vUv - vec2(0., e.y)), t = eye(vUv + vec2(0., e.y)) - P;
          vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(t.z) ? d : t));
          float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), radius = min(.9 * reach / -P.z, .18), sum = 0.;
          for (int s = 0; s < 3; s++) {
            float a = (float(s) + noise) * 1.0472; vec2 dir = vec2(cos(a), sin(a)); vec3 way = vec3(dir, 0.), ortho = way - dot(way, V) * V, axis = normalize(cross(way, V)), flatN = N - axis * dot(N, axis);
            float len = length(flatN), cosN = clamp(dot(flatN, V) / max(len, 1e-4), 0., 1.), n = sign(dot(ortho, flatN)) * acos(cosN); vec2 top = vec2(-1.);
            for (int k = 0; k < 2; k++) { float side = k == 0 ? -1. : 1.;
              for (int i = 1; i <= 4; i++) { float q = (float(i) - .5 + noise * .6) / 4.; vec2 u = vUv + dir * side * q * q * radius * vec2(size.y / size.x, 1.); vec3 D = eye(u) - P; float L = max(length(D), 1e-4); float c = mix(-1., dot(D / L, V), smoothstep(1.1, .5, L)); if (k == 0) top.x = max(top.x, c); else top.y = max(top.y, c); } }
            float h0 = n + max(-acos(clamp(top.x, -1., 1.)) - n, -1.5708), h1 = n + min(acos(clamp(top.y, -1., 1.)) - n, 1.5708);
            sum += len * .25 * ((cosN + 2. * h0 * sin(n) - cos(2. * h0 - n)) + (cosN + 2. * h1 * sin(n) - cos(2. * h1 - n)));
          }
          gl_FragColor = vec4(col.rgb, mix(clamp(sum / 3., 0., 1.), 1., smoothstep(30., 60., -P.z)));
        }` });
      const clean = new ShaderPass({ uniforms: passUniforms(), vertexShader: screenQuad, fragmentShader: `uniform sampler2D tDiffuse, tShade; ${DEPTH}
        void main(){ vec4 col = texture2D(tDiffuse, vUv); float z = eye(vUv).z, sum = 0., all = 0.;      // smooth the noise away, but not across edges
          for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) { vec2 u = vUv + (vec2(x, y) + .5) * 2. / size; float w = exp(-abs(eye(u).z - z) * 6. / (1. - z * .1)); sum += texture2D(tShade, u).a * w; all += w; }
          float ao = sum / max(all, 1e-4); gl_FragColor = vec4(col.rgb * mix(vec3(.10,.07,.09), vec3(1.), pow(ao, 1.5)), 1.); }` });
      // the measuring is done at half size into a picture of its own; the second pass cleans it up and lays it over the scene
      const half = new THREE.WebGLRenderTarget(8, 8, { depthBuffer: false }), draw = [look, clean].map((p) => p.render);
      look.needsSwap = false;
      const feed = (p, read) => { const u = p.uniforms; u.tDepth.value = read.depthTexture; u.size.value.set(read.width, read.height); u.unproject.value = camera.projectionMatrixInverse; u.reach.value = camera.projectionMatrix.elements[5] * 0.5; };
      look.render = (r, write, read) => { half.setSize(read.width >> 1, read.height >> 1); feed(look, read); draw[0].call(look, r, half, read); };
      clean.render = (r, write, read) => { feed(clean, read); clean.uniforms.tShade.value = half.texture; draw[1].call(clean, r, write, read); };
      for (const p of [look, clean]) p.material.blending = THREE.NoBlending;
      gtao = [look, clean]; composer.insertPass(look, 1); composer.insertPass(clean, 2);
    }
    for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.dispose(); t.depthTexture = on.gtao ? new THREE.DepthTexture(t.width, t.height, THREE.UnsignedIntType) : null; }
    gtao?.forEach((p) => (p.enabled = on.gtao));
  }
  const forward = new THREE.Vector3(), last = new THREE.Vector3(0, 0, -1), lastAt = new THREE.Vector3(), spot = new THREE.Vector3();
  let shake = 0, rush = 0;
  // spray where the fall hits the pond, and mist that hangs over it
  if (map.falls) { const [fx_, fz_] = map.falls; cloud({ count: 30, size: 2.6, color: 0xf2efe8, box: 6, drift: [0.25, 0, 0.2], height: 2.6, at: [fx_, 0, fz_ + 2.2], rise: 0.12, additive: false, alpha: 0.14 }); }
  function film(dt, dusk, still) {
    camera.getWorldDirection(forward);
    const turned = Math.atan2(forward.x, -forward.z) - Math.atan2(last.x, -last.z), turn = Math.atan2(Math.sin(turned), Math.cos(turned));
    const speed = lastAt.distanceTo(camera.position) / Math.max(dt, 0.001);
    const jump = lastAt.distanceTo(camera.position) > 3;                      // a cut is not motion
    last.copy(forward); lastAt.copy(camera.position);
    const want = on.blur && !still && !jump ? THREE.MathUtils.clamp(turn / Math.max(dt, 0.001) * 0.007, -0.022, 0.022) : 0;
    shake += (want - shake) * Math.min(1, dt * 12);
    rush += ((on.blur && !still && !jump ? THREE.MathUtils.clamp((speed - 2) * 0.0022, 0, 0.014) : 0) - rush) * Math.min(1, dt * 6);
    const u = cinema.uniforms;
    u.smear.value.set(shake, 0); u.zoom.value = rush;
    spot.copy(camera.position).addScaledVector(SUN, 400).project(camera);
    const facing = forward.dot(SUN);
    u.sunAt.value.set(spot.x * 0.5 + 0.5, spot.y * 0.5 + 0.5);
    u.rays.value = on.rays && facing > 0.2 ? Math.min(1, (facing - 0.2) * 2.2) * (1 - dusk) : 0;
    u.bars.value += ((still && on.grade ? 0.11 : 0) - u.bars.value) * Math.min(1, dt * 3);
    u.grade.value = on.grade ? 1 : 0; u.night.value = dusk;
    cinema.enabled = u.rays.value > 0 || on.grade || Math.abs(shake) > 1e-4 || rush > 1e-4;
    glow.sunView.value.copy(SUN).transformDirection(camera.matrixWorldInverse);
    glow.sssOn.value = on.sss ? 1 - dusk * 0.7 : 0;
  }

  return {
    on, relief, sandRelief, given, addMirror, clock, hush: (quiet) => { swarm.visible = !quiet && on.particles; }, translucent,
    set(name, value) {
      if (!(name in on) || on[name] === value) return;
      on[name] = value;
      if (name === "normal" || name === "rough") bumped.forEach(dress);
      if (name === "soft") shadows();
      if (name === "gtao") occlusion();
    },
    // called once a frame, after the camera has been placed
    update(dt, time, { focus, people, open, dusk, still }) {
      clock.value = time;
      here.value.copy(focus);
      swarm.visible = on.particles;
      for (const p of swarm.children) p.visible = open || !p.userData.fixed;
      feet(people, open);
      environment(dusk);
      water();
      film(dt, dusk, still);
    },
  };
}
