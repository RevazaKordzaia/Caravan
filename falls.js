// The waterfall. Water in the air is not a flat picture: it leaves the lip as a clear sheet, tears into
// ropes, then into drops, and throws spray up where it lands. Each of those stages is its own layer here.
import * as THREE from "three";

const NOISE = `float hs(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
  float fb(vec2 p){ return ns(p) * .5 + ns(p * 2.03 + 7.) * .27 + ns(p * 4.1 + 3.) * .15 + ns(p * 8.3) * .08; }`;
const OUT = `#include <tonemapping_fragment>
  #include <colorspace_fragment>`;

export function cascade(X, Z, clock, night, SUN) {
  const group = new THREE.Group(), V = (x, y, z) => new THREE.Vector3(x, y, z), uniforms = { time: clock, night, sun: { value: SUN } };
  group.renderOrder = 2;

  // 1. sheets, one behind the other: [centre, width at the lip, width at the foot, how far out, tear, top, seed]
  const sheet = (cx, w0, w1, out, tear, top, seed) => {
    const line = new THREE.CatmullRomCurve3([V(0, top + 0.1, -3.4), V(0, top - 0.08, -1.2), V(0, top - 0.42, 0.02 + out * 0.4), V(0, top * 0.72, 0.62 + out), V(0, top * 0.36, 1.1 + out), V(0, -0.15, 1.42 + out)]);
    const g = new THREE.PlaneGeometry(1, 1, 16, 36), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = 0.5 - p.getY(i), q = line.getPoint(v), u = p.getX(i), w = w0 + (w1 - w0) * v * v;
      p.setXYZ(i, X + cx + u * w, q.y, Z + q.z - u * u * 1.0 + Math.sin(u * 17 + seed) * 0.07 * Math.min(1, v * 3));
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...uniforms, tear: { value: tear }, seed: { value: seed }, wide: { value: w1 } },
      vertexShader: `varying vec2 u; varying vec3 w, n; uniform float time, seed; void main(){ u = vec2(uv.x, 1. - uv.y); vec3 q = position; float loose = smoothstep(.3, 1., u.y);
        q.x += sin(u.y * 9. - time * 5. + seed + uv.x * 4.) * .05 * loose; q.z += sin(u.y * 13. - time * 7. + uv.x * 9. + seed) * .06 * loose; w = q; n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.); }`,
      fragmentShader: `varying vec2 u; varying vec3 w, n; uniform float time, night, tear, seed, wide; uniform vec3 sun; ${NOISE}
        float ropes(vec2 q) {                                          // long threads that fall faster the further they have fallen
          float fall = sqrt(max(q.y - .28, 0.) * 1.4 + .02) * 3.1 + q.y * .6; float x = q.x * wide; x += (ns(vec2(x * 2.2 + seed, fall * 1.1 - time * 1.5)) - .5) * .22;
          return fb(vec2(x * 7. + seed, fall * 1.5 - time * 3.0)) * .62 + fb(vec2(x * 21. + seed * 3., fall * 2.6 - time * 4.2)) * .38; }
        void main(){
          float a = ropes(u), dx = ropes(u + vec2(.012, 0.)) - a, dy = ropes(u + vec2(0., .012)) - a;
          vec3 N = normalize(normalize(n) * (gl_FrontFacing ? 1. : -1.) + vec3(-dx * 7., dy * 3., 0.)), E = normalize(cameraPosition - w), S = normalize(sun);
          float air = smoothstep(.30, .62, u.y), white = smoothstep(.40 - air * .08, .74, a + air * .10);                      // more air, more white
          float sides = smoothstep(0., .16, u.x + (a - .5) * .22) * smoothstep(1., .84, u.x - (a - .5) * .22);
          float hold = mix(1., smoothstep(tear - .10, tear + .16, a), air);                                                 // the sheet tears into ropes
          float lightThrough = pow(max(dot(-E, S), 0.), 3.) * .9, spark = pow(max(dot(reflect(-E, N), S), 0.), 60.), edge = pow(1. - abs(dot(N, E)), 3.);
          float shade = .62 + .38 * clamp(N.y * .6 + .5 + dx * 5., 0., 1.);
          vec3 clear = mix(vec3(.06,.16,.19), vec3(.62,.60,.56), edge * .8), foam = vec3(.93,.94,.95) * shade;
          vec3 c = mix(clear, foam, white) + vec3(1.,.72,.42) * (lightThrough * (.25 + white * .5) + spark * 1.4); c *= 1. - night * .78;
          float alpha = sides * hold * mix(.40 + edge * .4, .93, white) * smoothstep(0., .05, u.y) * smoothstep(1.01, .93, u.y);
          gl_FragColor = vec4(c, alpha);
          ${OUT}
        }` }));
    m.renderOrder = 2; group.add(m);
  };
  sheet(0, 2.0, 2.3, -0.32, 0.30, 5.65, 3);                       // the clear water that runs down the rock
  sheet(0.05, 1.75, 2.1, 0, 0.42, 5.72, 11);                      // the main body
  sheet(-0.1, 1.5, 2.3, 0.2, 0.55, 5.76, 23);                    // loose ropes flung out in front
  sheet(-2.25, 0.32, 0.6, -0.12, 0.44, 5.0, 31); sheet(2.35, 0.22, 0.5, -0.1, 0.46, 4.7, 47);   // two thin side falls

  // 2. drops: small quads stretched along the way they fly, thrown in real arcs from the foot and shed from the sheet
  {
    const N = 520, base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
    const from = new Float32Array(N * 3), go = new Float32Array(N * 3), rest = new Float32Array(N * 3); let s = 9; const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      const shed = i % 4 === 0, a = r() * 6.283, out = 0.5 + r() * 1.7, up = shed ? -0.3 : 1.2 + r() * r() * 4.2;
      from.set(shed ? [X + (r() - 0.5) * 2.3, 1.6 + r() * 3, Z + 0.8 + r() * 0.5] : [X + (r() - 0.5) * 2.0, 0.0, Z + 1.35 + (r() - 0.5) * 0.5], i * 3);
      go.set([Math.cos(a) * out * (shed ? 0.2 : 1), up, Math.sin(a) * out * 0.8 + (shed ? 0.5 : 0.35)], i * 3);
      const life = shed ? 0.85 : (2 * up) / 9.8 + 0.05; rest.set([life, r() * 9, 0.012 + r() * r() * 0.034], i * 3);
    }
    g.setAttribute("from", new THREE.InstancedBufferAttribute(from, 3)); g.setAttribute("go", new THREE.InstancedBufferAttribute(go, 3)); g.setAttribute("rest", new THREE.InstancedBufferAttribute(rest, 3)); g.instanceCount = N;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
      vertexShader: `attribute vec3 from, go, rest; varying vec2 u; varying float k; uniform float time; void main(){ u = uv * 2. - 1.; float t = mod(time + rest.y, rest.x); k = t / rest.x;
        vec3 at = from + go * t + vec3(0., -4.9 * t * t, 0.), speed = go + vec3(0., -9.8 * t, 0.); vec4 c = viewMatrix * vec4(at, 1.); vec2 d = (viewMatrix * vec4(speed, 0.)).xy; float l = length(d); d = l > .01 ? d / l : vec2(0., 1.);
        c.xy += d * position.y * rest.z * (2. + l * 1.1) + vec2(-d.y, d.x) * position.x * rest.z * 2.; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 u; varying float k; uniform float night; void main(){ float d = dot(u, u); if (d > 1.) discard; gl_FragColor = vec4(mix(vec3(.75,.80,.83), vec3(1.25,1.15,1.), smoothstep(.5, 0., d)) * (1. - night * .75), (1. - d) * .85 * smoothstep(1., .8, k));
        ${OUT}
        }` }));
    m.frustumCulled = false; m.renderOrder = 4; group.add(m);
  }

  // 3. plumes: soft bursts of white water that swell up at the foot, lean outwards and thin away
  {
    const N = 26, base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.attributes.position = base.attributes.position; g.attributes.uv = base.attributes.uv;
    const key = new Float32Array(N * 4); for (let i = 0; i < N; i++) key.set([((i * 0.618) % 1) * 2 - 1, (i * 0.377) % 1, 0.7 + ((i * 0.733) % 1) * 0.7, i], i * 4);
    g.setAttribute("key", new THREE.InstancedBufferAttribute(key, 4)); g.instanceCount = N;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms,
      vertexShader: `attribute vec4 key; varying vec2 u; varying float k, id; uniform float time; void main(){ u = uv * 2. - 1.; float t = time / key.z + key.y; k = fract(t); id = key.w + floor(t) * 7.;
        float jig = fract(sin(id * 12.9) * 43758.5) - .5; vec3 at = vec3(${X.toFixed(2)} + key.x * 1.15 + key.x * k * .9 + jig * .4, .08 + k * (1.05 - k * .55) * (1. - abs(key.x) * .35), ${(Z + 1.5).toFixed(2)} + k * .75 + jig * .3);
        vec4 c = viewMatrix * vec4(at, 1.); c.xy += position.xy * vec2(.75 + k * 1.5, .7 + k * 1.25); gl_Position = projectionMatrix * c; }`,
      fragmentShader: `varying vec2 u; varying float k, id; uniform float time, night; uniform vec3 sun; ${NOISE}
        void main(){ float r = length(u); if (r > 1.) discard; float cloud = fb(u * 2.1 + id * 3.7 + vec2(0., -k * 1.4)), fine = fb(u * 6.5 + id * 1.3 + vec2(0., -k * 2.5));
          float body = smoothstep(.34, .78, cloud * .75 + fine * .42 + (1. - r) * .34 - .18 * k) * smoothstep(1., .55, r);
          float top = smoothstep(-.6, .7, u.y + (cloud - .5)); vec3 c = mix(vec3(.60,.66,.70), vec3(1.05,1.0,.93), top * .75 + fine * .25) * (1. - night * .78);
          gl_FragColor = vec4(c, body * .62 * smoothstep(0., .12, k) * pow(1. - k, 1.3));
          ${OUT}
        }` }));
    m.frustumCulled = false; m.renderOrder = 3; group.add(m);
  }
  return group;
}
