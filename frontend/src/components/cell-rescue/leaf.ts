// Cell Rescue, the opening shot (owner 2026-12-23): a real-looking leaf at dawn, with veins and dew. The camera comes down to
// its skin, to one tiny pore (stoma), and slips into the cell below. The pore is SHUT: it is night, and opening it is the
// student's first job. Everything is made in code; the costly patterns are drawn ONCE into textures (slow laptops).
import * as THREE from 'three';

/** Seconds: the leaf with the mission's name, then the way down. */
const HOLD = 2.5;
const DIVE = 3.2;
export const LEAF_SECONDS = HOLD + DIVE;

const LEN = 20, WIDE = 12, PATCH = 1.6;
/** Where the camera goes down (on the leaf, between two side veins). */
const AIM = { x: 0.6, z: 2.35 };
const NIGHT = '#0d1033';

const NOISE = /* glsl */ `
  vec2 hash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i).x, hash(i + vec2(1, 0)).x, f.x), mix(hash(i + vec2(0, 1)).x, hash(i + vec2(1, 1)).x, f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.15; }
  // x = distance to the nearest wall, y = a number per cell
  vec2 cells(vec2 x) {
    vec2 n = floor(x), f = fract(x), mr, mg; float md = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(i, j), r = g + 0.15 + 0.7 * hash(n + g) - f; float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
    float wall = 8.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(i, j), r = g + 0.15 + 0.7 * hash(n + g) - f;
      if (dot(mr - r, mr - r) > 0.0001) wall = min(wall, dot(0.5 * (mr + r), normalize(r - mr)));
    }
    return vec2(wall, hash(n + mg).y);
  }`;

/** Dawn: amber where the sun will rise, rose above it, then the last blue of the night. */
const SKY = /* glsl */ `
  const vec3 SUN = vec3(-0.56, 0.30, -0.77);
  vec3 sky(vec3 d) {
    float up = clamp(d.y, 0.0, 1.0), to = pow(clamp(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(SUN.x, 0.0, SUN.z))) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    vec3 low = mix(vec3(0.20, 0.20, 0.36), vec3(1.25, 0.66, 0.30), to);
    vec3 mid = mix(vec3(0.13, 0.17, 0.36), vec3(0.56, 0.36, 0.44), to);
    return mix(mix(low, mid, smoothstep(0.0, 0.32, up)), vec3(0.10, 0.17, 0.38), smoothstep(0.25, 0.95, up));
  }`;

/** One stoma seen from above: x = height, y = guard cell (0-1), z = the dark slit between the two. \`p\` in half-lengths. */
const STOMA = /* glsl */ `
  vec3 stoma(vec2 p) {
    float e = length(p * vec2(1.62, 1.0));
    float inside = 1.0 - smoothstep(0.93, 1.0, e);
    float across = abs(p.x) * 1.62 / sqrt(max(1.0 - min(p.y * p.y, 0.96), 0.04));
    float dome = sqrt(max(1.0 - pow(clamp(across * 2.0 - 1.0, -1.0, 1.0), 2.0), 0.0)) * sqrt(max(1.0 - min(p.y * p.y, 1.0), 0.0));
    float slit = (1.0 - smoothstep(0.018, 0.05, abs(p.x))) * (1.0 - smoothstep(0.42, 0.62, abs(p.y)));
    return vec3(dome * inside, inside, slit);
  }`;

function halfWidth(u: number): number {
  const s = Math.sin(Math.PI * Math.min(1, Math.max(0, u)) ** 0.78);
  const tip = Math.min(1, Math.max(0, (u - 0.72) / 0.28));
  return 5 * Math.max(0, s) ** 0.8 * (1 - 0.38 * tip * tip * (3 - 2 * tip));
}

/** The leaf's shape in space: folded along the midrib, hanging a little at the tip, with a wavy edge. */
function heightAt(x: number, z: number): number {
  const w = Math.max(0.2, halfWidth(x / LEN + 0.5)), k = Math.min(1, Math.abs(z) / w);
  return 0.26 * Math.sqrt(z * z + 0.12) - 0.022 * z * z - 0.011 * (x + 2) * (x + 2) + 0.2 * k * k * Math.sin(x * 1.25 + (z > 0 ? 0 : 1.9));
}

function bake(renderer: THREE.WebGLRenderer, w: number, h: number, fragmentShader: string, uniforms: Record<string, THREE.IUniform> = {}): THREE.WebGLRenderTarget {
  // half floats: the light is worked out from height steps, and 8 bits would show them as bands
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
  rt.texture.anisotropy = 8;
  const mat = new THREE.ShaderMaterial({ uniforms, fragmentShader, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }' });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene();
  quad.frustumCulled = false;
  scene.add(quad);
  renderer.setRenderTarget(rt);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose(); mat.dispose();
  return rt;
}

const smooth = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

export class LeafOpening {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 120);
  private readonly skin: THREE.WebGLRenderTarget;
  private readonly micro: THREE.WebGLRenderTarget;
  private readonly u: Record<string, THREE.IUniform>;
  private readonly aim = new THREE.Vector3();
  private readonly aimDir = new THREE.Vector3();
  private readonly start = new THREE.Vector3(8.4, 6.6, 9.6);
  private readonly startAt = new THREE.Vector3(0.1, 1.75, 0.2);

  constructor(renderer: THREE.WebGLRenderer, low: boolean) {
    const drops = this.placeDrops();
    const shade = low ? 0.5 : 1;

    // r = height, g = vein, b = colour change, a = shadow under the dew
    this.skin = bake(renderer, 2048 * shade, 1228 * shade, /* glsl */ `
      varying vec2 vUv; uniform vec3 uDrops[${drops.length}];
      ${NOISE}
      float line(float d, float w) { return exp(-(d * d) / (w * w)); }
      void main() {
        vec2 o = (vUv - 0.5) * vec2(${LEN.toFixed(1)}, ${WIDE.toFixed(1)});
        vec2 p = o + (vec2(fbm(o * 0.7), fbm(o * 0.7 + 20.0)) - 0.5) * vec2(0.5, 0.12) + (vec2(noise(o * 3.0), noise(o * 3.0 + 9.0)) - 0.5) * 0.07;
        float u = clamp(o.x / ${LEN.toFixed(1)} + 0.5, 0.0, 1.0), az = abs(p.y);
        float mid = line(p.y, mix(0.17, 0.035, u));
        // side veins leave the midrib in turn, left and right, and bend towards the tip
        float s = (p.x - az * 0.72 - az * az * 0.055) / 1.7 + (p.y > 0.0 ? 0.0 : 0.5), id = floor(s), f = abs(fract(s) - 0.5);
        float sec = line(f * 1.7 * 0.8, mix(0.075, 0.018, clamp(az / 4.6, 0.0, 1.0)));
        // small veins run like ladder steps between the side veins, then a fine net
        float t = az * 1.5 + p.x * 0.5 + fbm(p * 1.1 + id * 3.0) * 0.9 + hash(vec2(id, sign(p.y))).x;
        float ter = line(abs(fract(t) - 0.5) * 0.6, 0.022);
        vec2 net = cells(p * 2.9), fine = cells(p * 8.5 + 4.0);
        float r1 = line(net.x, 0.055), r2 = line(fine.x, 0.09);
        float vein = max(max(mid, sec * 0.9), max(ter * 0.5, max(r1 * 0.38, r2 * 0.2)));
        float puff = smoothstep(0.0, 0.42, f) * 0.36 * smoothstep(0.0, 0.5, az) + smoothstep(0.0, 0.3, net.x) * 0.045 + smoothstep(0.0, 0.35, fine.x) * 0.012;
        float height = puff - mid * 0.42 - sec * 0.17 - ter * 0.022 + noise(p * 26.0) * 0.004;
        float shadow = 1.0;
        for (int i = 0; i < ${drops.length}; i++) { vec2 d = (o - uDrops[i].xy - vec2(0.32, 0.42) * uDrops[i].z) / uDrops[i].z; shadow *= 1.0 - 0.6 * exp(-dot(d, d) * 0.9); }
        gl_FragColor = vec4(height, vein, fbm(p * 0.55 + 2.0) * 0.7 + net.y * 0.18 + noise(p * 5.0) * 0.12, shadow);
      }`, { uDrops: { value: drops.map((d) => new THREE.Vector3(d.x, d.z, d.r)) } });

    // the skin under a microscope: cells that fit like a jigsaw, and a few pores. r = height, g = wall, b = guard cell, a = slit
    this.micro = bake(renderer, 1536 * shade, 1536 * shade, /* glsl */ `
      varying vec2 vUv;
      ${NOISE} ${STOMA}
      vec2 turn(vec2 p, float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)) * p; }
      void main() {
        vec2 p = (vUv - 0.5) * 13.0;
        vec2 q = p + vec2(sin(p.y * 6.2 + noise(p * 1.4) * 5.0), sin(p.x * 6.2 + noise(p * 1.4 + 5.0) * 5.0)) * 0.115;
        vec2 c = cells(q * 0.92 + 3.0);
        vec4 col = vec4(sqrt(smoothstep(0.0, 0.42, c.x)) * 0.8, 1.0 - smoothstep(0.015, 0.075, c.x), 0.0, 0.0);
        vec4 at[6]; at[0] = vec4(3.1, 1.7, 0.7, 0.62); at[1] = vec4(-2.7, 2.3, -0.5, 0.66); at[2] = vec4(-3.4, -1.9, 0.3, 0.6);
        at[3] = vec4(1.9, -3.1, -0.9, 0.64); at[4] = vec4(5.0, -1.3, 0.2, 0.6); at[5] = vec4(0.3, 4.7, 1.1, 0.62);
        for (int i = 0; i < 6; i++) { vec3 s = stoma(turn(p - at[i].xy, at[i].z) / at[i].w); col = mix(col, vec4(s.x, 0.0, 1.0, s.z), s.y); }
        gl_FragColor = col;
      }`);

    this.u = {
      uSkin: { value: this.skin.texture }, uMicro: { value: this.micro.texture }, uAim: { value: new THREE.Vector2(AIM.x, AIM.z) },
      uNear: { value: 0 }, uDark: { value: 0 }, uNight: { value: new THREE.Color(NIGHT) },
    };
    this.scene.add(this.makeSky(), this.makeBlade(), this.makeStalk(), this.makeDrops(drops));
  }

  /* ------------------------------------------------------------------ parts */

  private makeBlade(): THREE.Mesh {
    const nu = 150, nv = 72, pos: number[] = [], index: number[] = [];
    for (let i = 0; i <= nu; i++) {
      const x = (i / nu - 0.5) * LEN, w = halfWidth(i / nu) + 0.004;
      for (let j = 0; j <= nv; j++) { const z = ((j / nv) * 2 - 1) * w; pos.push(x, heightAt(x, z), z); }
    }
    const row = nv + 1;
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * row + j; index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row); }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(index); geo.computeVertexNormals();
    // go down exactly on the drawn surface: take the nearest corner of the mesh
    const p = geo.attributes.position, n = geo.attributes.normal;
    let best = 0, far = Infinity;
    for (let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i) - AIM.x, p.getZ(i) - AIM.z); if (d < far) { far = d; best = i; } }
    this.aim.set(p.getX(best), p.getY(best), p.getZ(best));
    this.aimDir.set(n.getX(best), n.getY(best), n.getZ(best)).normalize();
    (this.u.uAim.value as THREE.Vector2).set(this.aim.x, this.aim.z);

    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: 'varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uSkin, uMicro; uniform vec2 uAim; uniform float uNear, uDark; uniform vec3 uNight;
        varying vec3 vP; varying vec3 vN;
        ${SKY} ${STOMA}
        void main() {
          vec3 V = normalize(cameraPosition - vP), N = vN / max(length(vN), 1e-4);
          float under = gl_FrontFacing ? 0.0 : 1.0;
          if (under > 0.5) N = -N;
          vec3 T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x), B = cross(T, N);
          if (B.z < 0.0) B = -B;
          vec2 size = vec2(${LEN.toFixed(1)}, ${WIDE.toFixed(1)}), uv = vP.xz / size + 0.5, e = vec2(1.0 / 1400.0, 0.0);
          vec4 s = texture2D(uSkin, uv);
          vec2 g = vec2(texture2D(uSkin, uv + e.xy).r - texture2D(uSkin, uv - e.xy).r, (texture2D(uSkin, uv + e.yx).r - texture2D(uSkin, uv - e.yx).r) * size.x / size.y) / (2.0 * e.x * size.x);
          g *= 0.42;
          vec3 base = mix(vec3(0.010, 0.072, 0.020), vec3(0.050, 0.190, 0.026), s.b);
          base = mix(base, vec3(0.20, 0.33, 0.09), s.g * 0.5);
          float gloss = 1.0, slit = 0.0;

          // close up: the skin's own cells take over
          vec2 q = (vP.xz - uAim) / ${PATCH.toFixed(1)};
          float k = uNear * (1.0 - smoothstep(0.34, 0.49, max(abs(q.x), abs(q.y))));
          if (k > 0.001) {
            vec2 mu = q + 0.5, me = vec2(1.0 / 1100.0, 0.0);
            vec4 m = texture2D(uMicro, mu);
            vec2 mg = vec2(texture2D(uMicro, mu + me.xy).r - texture2D(uMicro, mu - me.xy).r, texture2D(uMicro, mu + me.yx).r - texture2D(uMicro, mu - me.yx).r) / (2.0 * me.x) * 0.045;
            // the pore the camera goes to is worked out here, not read from the picture, so it stays sharp to the end
            vec2 c = q * 13.0 / 0.95; vec3 st = stoma(c); float h = 0.012;
            vec2 sg = vec2(stoma(c + vec2(h, 0.0)).x - stoma(c - vec2(h, 0.0)).x, stoma(c + vec2(0.0, h)).x - stoma(c - vec2(0.0, h)).x) / (2.0 * h) * 0.55;
            float ring = smoothstep(1.32, 1.02, length(c * vec2(1.62, 1.0)));
            m = mix(m, vec4(st.x, (1.0 - st.y) * ring * 0.8, 1.0, st.z), max(st.y, ring)); mg = mix(mg, sg, max(st.y, ring));
            vec3 cell = mix(vec3(0.045, 0.15, 0.05), vec3(0.10, 0.27, 0.075), m.r) + vec3(0.02, 0.05, 0.0) * s.b;
            cell = mix(cell, vec3(0.20, 0.36, 0.15), m.g * 0.6);
            // guard cells are greener: they hold chloroplasts, the other skin cells do not
            vec2 dots = fract(c * 3.6 + 0.35 * sin(c.yx * 5.0)) - 0.5;
            vec3 guard = mix(vec3(0.07, 0.27, 0.06), vec3(0.17, 0.46, 0.09), m.r) + vec3(-0.03, 0.10, -0.02) * (1.0 - smoothstep(0.10, 0.26, length(dots))) * m.r;
            cell = mix(cell, guard, m.b * (1.0 - m.g));
            base = mix(base, cell, k); g = mix(g, clamp(mg, -1.6, 1.6), k); slit = m.a * k; gloss = mix(1.0, 0.22, k);
          }
          N = normalize(N - T * g.x - B * g.y);

          float sun = max(dot(N, SUN), 0.0), nv = max(dot(N, V), 0.0);
          vec3 H = normalize(SUN + V); float nh = max(dot(N, H), 0.0);
          vec3 warm = vec3(1.0, 0.66, 0.38);
          vec3 c = base * (mix(vec3(0.16, 0.20, 0.27), vec3(0.42, 0.55, 0.80), N.y * 0.5 + 0.5) + warm * sun * 2.3 * mix(0.35, 1.0, s.a));
          c *= mix(0.6, 1.0, s.a);
          // light that comes through the blade, strongest when looking towards the sun; veins let less of it through
          float through = pow(max(dot(-V, SUN), 0.0), 2.0) * 0.34 + 0.03 + under * 0.4;
          c += vec3(0.34, 0.46, 0.05) * (0.35 + 0.65 * s.b) * (1.0 - 0.45 * s.g) * through * (1.0 - k);
          // the waxy shine
          float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
          c += sky(reflect(-V, N)) * fres * 0.42 * gloss + warm * (pow(nh, 90.0) * 0.42 + pow(nh, 16.0) * 0.055) * gloss * s.a;
          c = mix(c, vec3(0.004, 0.010, 0.022), slit * 0.94);
          // slipping in: the dark grows out of the slit
          float r = length(q * 13.0 / 0.95);
          c = mix(c, uNight, smoothstep(0.0, 0.5, uDark * 1.5 - r * 1.1) * step(0.001, uDark));
          gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    mesh.frustumCulled = false;
    return mesh;
  }

  private makeStalk(): THREE.Mesh {
    const y = heightAt(-LEN / 2, 0);
    const path = new THREE.CatmullRomCurve3([[-9.0, -0.02, 0], [-10, 0.02, 0], [-12, 0.05, -0.2], [-15, -0.5, -1.0], [-20, -3.2, -2.6]].map(([x, d, z]) => new THREE.Vector3(x, y + d, z)));
    return new THREE.Mesh(new THREE.TubeGeometry(path, 40, 0.17, 12), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP; varying vec3 vN; ${SKY}
        void main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
          vec3 c = vec3(0.12, 0.24, 0.06) * (0.5 + 0.5 * N.y + vec3(1.0, 0.66, 0.38) * max(dot(N, SUN), 0.0) * 2.6) + sky(reflect(-V, N)) * pow(1.0 - max(dot(N, V), 0.0), 4.0) * 0.4;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  }

  private placeDrops(): { x: number; z: number; r: number }[] {
    // the same dew every time; none where the camera goes down
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const out: { x: number; z: number; r: number }[] = [{ x: 4.3, z: 2.6, r: 0.46 }, { x: 5.6, z: 0.9, r: 0.3 }, { x: 1.9, z: 4.0, r: 0.34 }, { x: -2.4, z: 1.3, r: 0.38 }];
    for (let i = 0; i < 600 && out.length < 34; i++) {
      const x = (rnd() - 0.5) * 18, w = halfWidth(x / LEN + 0.5), z = (rnd() * 2 - 1) * w * 0.9, r = 0.07 + rnd() ** 3 * 0.3;
      if (Math.hypot(x - AIM.x, z - AIM.z) < 1.15 + r || out.some((d) => Math.hypot(d.x - x, d.z - z) < (d.r + r) * 1.25)) continue;
      out.push({ x, z, r });
    }
    return out;
  }

  private makeDrops(drops: { x: number; z: number; r: number }[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 36, 26), new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */ `varying vec3 vP; varying vec3 vN; varying vec3 vO;
        void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vP = w.xyz; vO = position;
          mat3 m = mat3(instanceMatrix); vN = m * (normal / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2])));
          gl_Position = projectionMatrix * modelViewMatrix * w; }`,
      fragmentShader: /* glsl */ `uniform sampler2D uSkin; varying vec3 vP; varying vec3 vN; varying vec3 vO;
        ${SKY}
        void main() {
          vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
          float nv = max(dot(N, V), 0.0), fres = 0.03 + 0.97 * pow(1.0 - nv, 5.0);
          // water bends the light: the leaf under the drop is seen turned round and larger
          vec3 R = refract(-V, N, 0.75);
          vec4 s = texture2D(uSkin, (vP.xz + R.xz * 0.42) / vec2(${LEN.toFixed(1)}, ${WIDE.toFixed(1)}) + 0.5);
          vec3 leaf = mix(mix(vec3(0.020, 0.10, 0.026), vec3(0.085, 0.24, 0.04), s.b), vec3(0.30, 0.44, 0.15), s.g * 0.6);
          // the side away from the sun glows: the drop works as a lens
          float lens = pow(clamp(dot(normalize(vO.xz + 1e-4), -normalize(SUN.xz)) * 0.5 + 0.5, 0.0, 1.0), 3.0) * smoothstep(0.15, 0.85, length(vO.xz));
          vec3 c = leaf * (vec3(0.34, 0.46, 0.68) + vec3(2.6, 2.0, 0.9) * lens * 1.5);
          c *= mix(0.45, 1.0, smoothstep(0.0, 0.45, nv));
          c += sky(reflect(-V, N)) * fres * 0.75;
          float hot = pow(max(dot(reflect(-V, N), SUN), 0.0), 420.0) * 5.0 + pow(max(dot(N, normalize(vec3(0.25, 0.9, 0.30))), 0.0), 260.0) * 0.55;
          c += vec3(1.0, 0.88, 0.70) * hot;
          gl_FragColor = vec4(min(max(c, vec3(0.0)), vec3(6.0)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), drops.length);
    const up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), n = new THREE.Vector3(), h = 0.02;
    drops.forEach((d, i) => {
      n.set(-(heightAt(d.x + h, d.z) - heightAt(d.x - h, d.z)) / (2 * h), 1, -(heightAt(d.x, d.z + h) - heightAt(d.x, d.z - h)) / (2 * h)).normalize();
      q.setFromUnitVectors(up, n);
      m.compose(new THREE.Vector3(d.x, heightAt(d.x, d.z), d.z).addScaledVector(n, d.r * 0.16), q, new THREE.Vector3(d.r, d.r * 0.6, d.r));
      mesh.setMatrixAt(i, m);
    });
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The garden behind, far out of focus. */
  private makeSky(): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { uAspect: { value: 1.8 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uAspect; ${NOISE}
        void main() {
          vec2 p = vec2(vUv.x * uAspect, vUv.y);
          vec3 c = mix(vec3(0.030, 0.075, 0.060), vec3(0.10, 0.13, 0.20), smoothstep(0.15, 0.95, vUv.y));
          float glow = exp(-dot((vUv - vec2(0.36, 0.93)) * vec2(1.5, 2.3), (vUv - vec2(0.36, 0.93)) * vec2(1.5, 2.3)) * 2.4);
          c += vec3(0.95, 0.46, 0.20) * glow * 0.85;
          // soft dark shapes of other leaves
          c *= mix(0.55, 1.12, smoothstep(0.30, 0.68, noise(p * 2.6 + 3.0) * 0.7 + noise(p * 5.2) * 0.3));
          for (int i = 0; i < 12; i++) {
            vec2 h = hash(vec2(float(i), 4.0)), at = vec2(h.x * uAspect, 0.50 + h.y * 0.5); float r = 0.030 + 0.055 * hash(vec2(float(i), 9.0)).x, d = length(p - at);
            c += mix(vec3(0.20, 0.30, 0.10), vec3(0.75, 0.42, 0.18), h.y) * (1.0 - smoothstep(r * 0.82, r, d)) * (0.10 + 0.10 * smoothstep(0.3 * r, r, d));
          }
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false; m.renderOrder = -10;
    m.onBeforeRender = () => { (m.material as THREE.ShaderMaterial).uniforms.uAspect.value = this.camera.aspect; };
    return m;
  }

  /* ------------------------------------------------------------------ the shot */

  /** \`t\` = seconds since the start. Returns the part on screen: 0 the leaf, 1 on the way down, 2 slipping in. */
  update(t: number): 0 | 1 | 2 {
    const wide = this.camera.aspect < 1.2 ? 1.2 / this.camera.aspect : 1;
    const dive = Math.min(1, Math.max(0, (t - HOLD) / DIVE)), k = dive * dive * (3 - 2 * dive);
    // a slow drift first, so that nothing stands still
    const drift = Math.min(t, HOLD + 1) * 0.055;
    const from = this.start.clone().sub(this.startAt).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.1 - drift), d0 = from.length() * wide * (1 - drift * 0.25);
    const dist = Math.exp(THREE.MathUtils.lerp(Math.log(d0), Math.log(0.036), k));
    // straight down at the end, turned so that the slit of the pore stands upright on the screen
    const dir = from.normalize().lerp(this.aimDir, smooth(dive * 1.5)).normalize();
    // the nearer the camera, the more exactly it looks at the pore
    const look = this.startAt.clone().lerp(this.aim, 1 - (dist / d0) ** 1.25 * (1 - smooth((dive - 0.3) / 0.5)));
    this.camera.position.copy(look).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.0015, dist * 0.08); this.camera.far = 60 + dist;
    this.camera.updateProjectionMatrix();
    const turn = smooth(dive * 1.4);
    this.camera.up.set(0, 1 - turn, -turn).normalize();
    this.camera.lookAt(look);
    this.u.uNear.value = smooth((Math.log(4.2) - Math.log(dist)) / (Math.log(4.2) - Math.log(0.9)));
    this.u.uDark.value = smooth((dive - 0.84) / 0.16) * 1.4;
    return dive <= 0 ? 0 : dive < 0.84 ? 1 : 2;
  }

  dispose(): void {
    this.scene.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); if (m instanceof THREE.InstancedMesh) m.dispose(); });
    this.skin.dispose(); this.micro.dispose();
  }
}
