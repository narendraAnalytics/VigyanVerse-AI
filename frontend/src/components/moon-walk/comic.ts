// The opening page as a comic: one picture effect over the 3D view. First black ink on paper; inside the circle of the
// wave (drop.ts) strong comic colours. It melts away when the mission starts and is then thrown out (engine.ts, paint).
import { Vector2 } from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const SHADER = {
  name: 'Comic',
  uniforms: {
    tDiffuse: { value: null }, res: { value: new Vector2(1, 1) }, at: { value: new Vector2() },
    /** the wave has come this far, pixels; < 0 = no wave yet */ reach: { value: -1 },
    /** seconds since the drop hit the page */ age: { value: 0 },
    /** colour everywhere at once (no wave), 0 to 1 */ all: { value: 0 },
    /** 1 = a comic, 0 = the real picture */ amount: { value: 1 },
    /** pixels of the picture in one pixel of the page */ ratio: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 res; uniform vec2 at;
    uniform float reach; uniform float age; uniform float all; uniform float amount; uniform float ratio;
    varying vec2 vUv;
    float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
    vec3 pic(vec2 p) { return clamp(texture2D(tDiffuse, p / res).rgb, 0.0, 1.0); }
    void main() {
      vec2 p = vUv * res, way = p - at;
      float d = length(way), wave = 0.0;
      if (reach >= 0.0) {
        // the page bends like water: strongest at the front of the wave, weaker behind it
        float back = (reach - d) / ratio;
        wave = sin(back * 0.075) * exp(-abs(back) / (back > 0.0 ? 150.0 : 16.0)) * exp(-age * 0.4) * 15.0 * ratio;
      }
      vec2 q = p + way / max(d, 1.0) * wave * amount;
      vec3 real = pic(q);
      float e = 1.15 * ratio;
      vec3 a = pic(q + vec2(-e, -e)), b = pic(q + vec2(e, -e)), c = pic(q + vec2(-e, e)), f = pic(q + vec2(e, e));
      vec3 g1 = f - a, g2 = c - b, soft = (real * 2.0 + a + b + c + f) / 6.0;
      float line = smoothstep(0.2, 0.46, sqrt(dot(g1, g1) + dot(g2, g2)));
      float l = lum(soft);

      // printed dots, on a grid that stands at an angle
      vec2 s = mat2(0.7071, -0.7071, 0.7071, 0.7071) * p / (5.2 * ratio);
      float dot0 = length(fract(s) - 0.5), blur = 0.16 / ratio;

      // 1. black ink on cream paper
      float shade = smoothstep(0.62, 0.12, l);
      float inked = max(line, max(1.0 - smoothstep(0.05, 0.1, l), 1.0 - smoothstep(shade * 0.6 - blur, shade * 0.6 + blur, dot0)));
      vec3 bw = mix(vec3(0.99, 0.965, 0.89), vec3(0.075, 0.065, 0.09), inked);

      // 2. comic colours: white and grey things get a colour from light and shade, coloured things keep theirs, only stronger
      float hi = max(soft.r, max(soft.g, soft.b)), lo = min(soft.r, min(soft.g, soft.b)), sat = hi > 0.02 ? (hi - lo) / hi : 0.0;
      float steps = floor(l * 5.0 + 0.5) / 5.0, tone = mix(l, steps, 0.75), side = smoothstep(0.45, 1.0, vUv.x);
      vec3 dark = vec3(0.20, 0.10, 0.52), mid = mix(vec3(0.05, 0.70, 0.95), vec3(1.0, 0.40, 0.55), side), light = vec3(1.0, 0.95, 0.72);
      vec3 paint = tone < 0.5 ? mix(dark, mid, smoothstep(0.04, 0.42, tone)) : mix(mid, light, smoothstep(0.6, 0.97, tone));
      vec3 own = clamp(mix(vec3(l), soft, 1.35) * min(1.35, 0.97 / max(hi, 0.05)), 0.0, 1.0); // the hue stays: our flag must keep its saffron and green
      vec3 pop = mix(paint, own, smoothstep(0.34, 0.62, sat) * smoothstep(0.08, 0.2, hi));
      // the black sky: deep violet with bigger dots towards the bottom
      float sky = 1.0 - smoothstep(0.03, 0.09, min(l, lum(real)));
      float star = smoothstep(0.1, 0.3, lum(real)) * step(max(max(lum(a), lum(b)), max(lum(c), lum(f))), 0.07);
      float far = 0.12 + 0.3 * (1.0 - vUv.y);
      pop = mix(pop, mix(vec3(0.13, 0.07, 0.36), vec3(0.33, 0.14, 0.62), 1.0 - smoothstep(far - blur, far + blur, dot0)), sky);
      float dots = smoothstep(0.55, 0.2, l) * 0.42 * (1.0 - sky);
      pop *= 1.0 - 0.28 * (1.0 - smoothstep(dots - blur, dots + blur, dot0)) * step(0.02, dots);
      pop = mix(pop, vec3(0.075, 0.05, 0.13), line * 0.92 * (1.0 - sky));
      pop = mix(pop, vec3(1.0, 0.95, 0.72), star); // stars stay light

      float seen = max(all, reach < 0.0 ? 0.0 : 1.0 - smoothstep(reach - 3.0 * ratio, reach + 3.0 * ratio, d));
      gl_FragColor = vec4(mix(pic(p), mix(bw, pop, seen), amount), 1.0);
    }`,
};

export class ComicPass extends ShaderPass {
  constructor() { super(SHADER); }
  setSize(w: number, h: number): void { (this.uniforms.res.value as Vector2).set(w, h); }
  /** Where the drop fell and how far its wave has come, in pixels of the page, from the top left corner. */
  wave(x: number, y: number, reach: number, age: number, ratio: number): void {
    const u = this.uniforms;
    (u.at.value as Vector2).set(x * ratio, (u.res.value as Vector2).y - y * ratio); u.reach.value = reach * ratio; u.age.value = age;
  }
}
