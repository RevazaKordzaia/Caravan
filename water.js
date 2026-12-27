// The oasis: a pond with a real bed. The surface bends what lies below it, mirrors what stands above it,
// and carries a slow current; light is focused into moving lines on the bed, and koi swim in between.
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

export const LEVEL = -0.12;                                           // height of the surface
export function pondShader(pools) {
  return `const vec3 POOLS[${pools.length}] = vec3[](${pools.map(([x, z, r]) => `vec3(${x.toFixed(2)},${z.toFixed(2)},${r.toFixed(2)})`).join(",")});
    float pond(vec2 p){ float d = -99.; for (int i = 0; i < ${pools.length}; i++) d = max(d, POOLS[i].z - distance(p, POOLS[i].xy)); return d; }
    float bedHeight(float d){ return .05 - 1.75 * smoothstep(-.3, 3.6, d); }
    float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i), wh(i+vec2(1,0)), f.x), mix(wh(i+vec2(0,1)), wh(i+vec2(1,1)), f.x), f.y); }
    // caustics: two nets of thin bright lines slide over each other; where both agree the light is focused
    float net(vec2 p, float t){ vec2 q = p + vec2(wn(p * .9 + t * .35), wn(p * .9 + 7. - t * .3)) * 1.3; return 1. - abs(2. * wn(q * 1.5 + t * .12) - 1.); }
    float caustic(vec2 p, float t){ return pow(min(net(p, t), net(p * 1.12 + 3.7, -t * .9)), 7.) * 2.6; }`;
}

export function koiSchool(count, clock, sizeOf, depthTint) {
  const ring = 8, rows = [[-0.5, 0.02, 0.05], [-0.36, 0.035, 0.06], [-0.18, 0.075, 0.095], [0.02, 0.11, 0.12], [0.2, 0.115, 0.12], [0.36, 0.085, 0.09], [0.46, 0.05, 0.055], [0.5, 0.01, 0.01]], pos = [], idx = [];
  for (const [x, w, h] of rows) for (let k = 0; k < ring; k++) { const a = k / ring * 6.2832; pos.push(x, Math.sin(a) * h, Math.cos(a) * w); }
  for (let r = 0; r < rows.length - 1; r++) for (let k = 0; k < ring; k++) { const a = r * ring + k, b = r * ring + (k + 1) % ring; idx.push(a, b, a + ring, b, b + ring, a + ring); }
  const fin = (...t) => { const at = pos.length / 3; pos.push(...t); idx.push(at, at + 1, at + 2); };
  fin(-0.46, 0.01, 0, -0.82, 0.05, 0.16, -0.70, 0.02, 0.0); fin(-0.46, 0.01, 0, -0.70, 0.02, 0.0, -0.82, 0.05, -0.16);      // tail
  fin(0.22, -0.02, 0.09, 0.02, -0.04, 0.29, 0.08, -0.02, 0.09); fin(0.22, -0.02, -0.09, 0.08, -0.02, -0.09, 0.02, -0.04, -0.29); // side fins
  fin(0.12, 0.11, 0, -0.18, 0.2, 0.01, -0.14, 0.08, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const look = new Float32Array(count); for (let i = 0; i < count; i++) look[i] = i * 1.618 + 0.37; g.setAttribute("look", new THREE.InstancedBufferAttribute(look, 1));
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35 });
  m.onBeforeCompile = (s) => {
    s.uniforms.clock = clock;
    s.vertexShader = "attribute float look; uniform float clock; varying vec3 vAt; varying float vLook;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vAt = position; vLook = look; { float back = .5 - position.x; transformed.z += sin(position.x * 5.5 + clock * (6. + fract(look) * 3.) + look * 9.) * .11 * back * back; }     // the wave grows towards the tail`);
    s.fragmentShader = "varying vec3 vAt; varying float vLook;\nfloat kh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5); } float kn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(kh(i),kh(i+vec2(1,0)),f.x),mix(kh(i+vec2(0,1)),kh(i+vec2(1,1)),f.x),f.y); }\n" +
      s.fragmentShader.replace("#include <color_fragment>", `{ float kind = fract(vLook * 3.7), spot = smoothstep(.48, .56, kn(vAt.xz * vec2(5., 7.) + vLook * 13.)), ink = smoothstep(.66, .72, kn(vAt.xz * vec2(8., 9.) + vLook * 31.));
        vec3 white = vec3(.95,.90,.82), red = vec3(.95,.16,.03), gold = vec3(1.,.55,.08), dark = vec3(.05,.05,.07);
        vec3 c = kind < .45 ? mix(white, red, spot) : kind < .7 ? mix(mix(white, red, spot), dark, ink) : kind < .88 ? mix(gold, vec3(1.,.72,.3), spot) : mix(dark, gold, spot);
        c = mix(c, c * .75, step(vAt.x, -.5) * .6); diffuseColor.rgb = c * vec3(${depthTint}); }`);
  };
  const mesh = new THREE.InstancedMesh(g, m, count); mesh.frustumCulled = false;
  const fish = Array.from({ length: count }, (_, i) => ({ ...sizeOf(i), i, x: 0, z: 0, yaw: 0 })), d = new THREE.Object3D();
  mesh.swim = (time) => {
    for (const f of fish) {
      const at = (t) => { const a = f.start + t * f.speed, r = f.r + f.wander * Math.sin(t * 0.21 + f.i * 2.1); return [f.x0 + Math.cos(a) * r, f.z0 + Math.sin(a) * r]; };
      const [x, z] = at(time), [nx, nz] = at(time + 0.15); f.yaw = Math.atan2(-(nz - z), nx - x);
      d.position.set(x, f.y + Math.sin(time * 0.6 + f.i) * f.bob, z); d.rotation.set(0, f.yaw, 0); d.scale.setScalar(f.size); d.updateMatrix(); mesh.setMatrixAt(f.i, d.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return mesh;
}

export function createPond({ parent, falls, pools, clock, SUN, night, sandMaterial, fx }) {
  const shade = pondShader(pools), x0 = Math.min(...pools.map((p) => p[0] - p[2])) - 2, x1 = Math.max(...pools.map((p) => p[0] + p[2])) + 2, z0 = Math.min(...pools.map((p) => p[1] - p[2])) - 2, z1 = Math.max(...pools.map((p) => p[1] + p[2])) + 2;
  const deep = (x, z) => Math.max(...pools.map(([a, b, r]) => r - Math.hypot(x - a, z - b))), step = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // ---- the bed ----
  const bed = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / 0.45), Math.round((z1 - z0) / 0.45)).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), p = bed.attributes.position, uv = bed.attributes.uv;
  for (let i = 0; i < p.count; i++) { const d = deep(p.getX(i), p.getZ(i)); p.setY(i, 0.05 - 1.75 * step(-0.3, 3.6, d) - (d < -1.3 ? 0.2 : 0)); uv.setXY(i, p.getX(i) / 5, p.getZ(i) / 5); }
  bed.computeVertexNormals();
  const ground = sandMaterial;
  ground.onBeforeCompile = (s) => {
    s.uniforms.clock = clock; s.uniforms.night = night;
    s.vertexShader = "varying vec3 vBed;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vBed = position;");
    s.fragmentShader = `varying vec3 vBed; uniform float clock, night; ${shade}\n` + s.fragmentShader
      .replace("#include <color_fragment>", "#include <color_fragment>\n { float wet = smoothstep(.06, -.06, vBed.y); diffuseColor.rgb *= mix(vec3(1.), vec3(.55,.56,.5), wet); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16,.22,.12), smoothstep(.45,.7,wn(vBed.xz * .8)) * smoothstep(-.3,-1.1,vBed.y) * .7); }")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float below = ${LEVEL.toFixed(2)} - vBed.y; if (below > 0.) { float t = clock; vec2 q = vBed.xz + vec2(.62,-.68) * below; float s = .03; vec3 c = vec3(caustic(q + s, t), caustic(q, t), caustic(q - s, t));
          totalEmissiveRadiance += c * vec3(1.,.92,.72) * diffuseColor.rgb * 1.7 * smoothstep(0., .25, below) * exp(-below * .55) * (1. - night * .85); } }`);
  };
  const bedMesh = new THREE.Mesh(bed, ground); bedMesh.receiveShadow = true; parent.add(bedMesh);
  // ---- fish ----
  const koi = koiSchool(16, clock, (i) => { const [x, z, r] = pools[i < 9 ? 0 : i < 13 ? 1 : 2], room = r - 2.4; return { x0: x, z0: z, r: room * (0.45 + 0.4 * ((i * 0.618) % 1)), wander: room * 0.15, start: i * 2.4, speed: (i % 3 ? 1 : -1) * (0.55 + (i % 4) * 0.12) / Math.max(1.6, room * 0.6), y: LEVEL - 0.17 - (i % 3) * 0.08, bob: 0.03, size: 1.15 + (i % 5) * 0.16 }; }, "1.9");
  parent.add(koi);
  // ---- the surface ----
  const behind = { value: null }, screen = { value: new THREE.Vector2(1, 1) }, sheet = new THREE.PlaneGeometry(x1 - x0 - 2.6, z1 - z0 - 2.6);
  const shader = (full) => ({
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() } },
    vertexShader: "uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 w; void main(){ vUv = textureMatrix * vec4(position,1.); vec4 q = modelMatrix * vec4(position,1.); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }",
    fragmentShader: `uniform sampler2D tDiffuse, behind; uniform vec2 screen; uniform vec3 sun; uniform float clock, night; varying vec4 vUv; varying vec3 w; ${shade}
      // flow map: a slow whirl round each pool and out through the necks between them
      vec2 flow(vec2 p){ vec2 f = vec2(0.); for (int i = 0; i < ${pools.length}; i++) { vec2 a = p - POOLS[i].xy; float r = length(a) / POOLS[i].z; f += vec2(-a.y, a.x) / max(length(a), .5) * smoothstep(1.1, .5, r) * smoothstep(0., .4, r) * (i == 1 ? -1. : 1.); } return f * .55; }
      const vec2 FALL = vec2(${falls ? `${falls[0].toFixed(2)}, ${(falls[1] + 1.6).toFixed(2)}` : "999., 999."});
      float waves(vec2 p){ return wn(p * 2.1) * .55 + wn(p * 4.7 + 5.) * .28 + wn(p * 9.5 + 9.) * .12; }
      float height(vec2 p){ vec2 f = flow(p); float a = fract(clock * .28), b = fract(a + .5), m = abs(a * 2. - 1.);        // two copies ride the current and take turns
        return mix(waves(p - f * a * 3.), waves(p - f * b * 3. + 17.3), m) + sin(p.x * .9 + clock * .8) * .05 + sin(p.y * 1.1 - clock * .7) * .05 + sin(distance(p, FALL) * 7. - clock * 8.) * exp(-distance(p, FALL) * .55) * .55; }
      void main(){
        vec2 p = w.xz; float d = pond(p); if (d < -.25) discard;
        float depth = max(0., ${LEVEL.toFixed(2)} - bedHeight(d)), e = .07, h0 = height(p); vec3 n = normalize(vec3((h0 - height(p + vec2(e, 0.))) * .16 / e, 1., (h0 - height(p + vec2(0., e))) * .16 / e));
        vec3 v = normalize(cameraPosition - w); float away = distance(cameraPosition, w), fres = .025 + .975 * pow(1. - max(dot(n, v), 0.), 5.);
        vec3 hide = 1. - exp(-depth / max(v.y, .22) * vec3(.95, .26, .27)), body = mix(vec3(.035, .19, .185), vec3(.005,.02,.04), night);
        vec3 r = reflect(-v, n); r.y = abs(r.y); vec3 air = mix(mix(vec3(.95,.66,.42), vec3(.30,.42,.60), smoothstep(0., .6, r.y)), vec3(.04,.06,.15), night);
        vec3 glint = vec3(1.5,1.05,.6) * pow(max(dot(r, sun), 0.), 420.) * 5. * (1. - night);
        float shore = smoothstep(.13, .02, depth + (h0 - .5) * .09) * smoothstep(-.02, .02, depth); { float q = distance(p * vec2(.8, 1.), FALL * vec2(.8, 1.)); shore = max(shore, smoothstep(3.6, .3, q + (h0 - .5) * 2.6) * 1.5); }          // foam rides out from the fall
        ${full ? `vec2 at = gl_FragCoord.xy / screen; vec2 bend = (viewMatrix * vec4(n.x, 0., n.z, 0.)).xy * min(depth, .7) * .62 / (1. + away * .22);
        vec3 below = vec3(texture2D(behind, at + bend * 1.12).r, texture2D(behind, at + bend).g, texture2D(behind, at + bend * .88).b);
        vec4 m = vUv; m.xy += n.xz * .35 * m.w; vec3 mirror = mix(texture2DProj(tDiffuse, m).rgb, air, .15);
        vec3 c = mix(mix(below, body, hide), mirror, fres) + glint; gl_FragColor = vec4(mix(c, vec3(.92,.84,.72) * (1. - night * .8), shore * .55), 1.);`
        : `float a = clamp(max(hide.g, fres), 0., 1.); gl_FragColor = vec4(mix(mix(body, air, fres) + glint, vec3(.92,.84,.72) * (1. - night * .8), shore * .5), max(a, shore * .5));`}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const give = (m) => { Object.assign(m.uniforms, { behind, screen, sun: { value: SUN }, clock, night }); m.transparent = true; m.depthWrite = false; return m; };
  const place = (m) => { m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, LEVEL, (z0 + z1) / 2); m.renderOrder = 1; parent.add(m); return m; };
  const flat = place(new THREE.Mesh(sheet, give(new THREE.ShaderMaterial(shader(false)))));
  const mirror = place(new Reflector(sheet, { textureWidth: 384, textureHeight: 224, shader: shader(true), clipBias: 0.003 })); give(mirror.material);
  const draw = mirror.onBeforeRender, size = new THREE.Vector2(); let turn = 0;
  mirror.onBeforeRender = function (renderer, ...rest) {
    if (turn++ % 2 === 0) { koi.visible = false; fx.hush(true); draw.call(this, renderer, ...rest); fx.hush(false); koi.visible = true; }     // the mirror picture is renewed every second frame
    const target = renderer.getRenderTarget(); if (target) size.set(target.width, target.height); else renderer.getDrawingBufferSize(size);
    if (!behind.value || behind.value.image.width !== size.x || behind.value.image.height !== size.y) { behind.value?.dispose(); behind.value = new THREE.FramebufferTexture(size.x, size.y); if (target) behind.value.type = target.texture.type; behind.value.minFilter = behind.value.magFilter = THREE.LinearFilter; screen.value.copy(size); }
    renderer.copyFramebufferToTexture(behind.value);                                                                                      // what is already drawn is what the water bends
  };
  fx.addMirror({ mirror, flat, x: -61, z: -28, r: 12 });
  return { koi, inside: (x, z) => deep(x, z) };
}
