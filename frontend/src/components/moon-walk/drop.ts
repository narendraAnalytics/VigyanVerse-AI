// The start button of the opening page: a drop of colour falls on the comic page, and its waves bring the colours
// (owner 2026-12-28). It falls on the page, like paint on paper: water does not fall like this outside a space station.
import type { MoonEngine } from './engine';

/** seconds: the fall, the way of the wave to the last corner, a look at the colours, the page slides away */
const FALL = 0.8, WAVE = 3.1, LOOK = 0.9, AWAY = 0.38; // slow enough to enjoy the waves (owner 2026-12-28)
/** the wave runs fast at first and slower at the end */
const EASE = 1.25;
const INK = '#15101f', COLOURS = ['#ff9a33', '#ff4f9a', '#27b4ff', '#2fd36b', '#ffd23f'];
/** everything on the page that hops when the wave passes under it */
const FLOATS = '.mw-kicker, .mw-hero h1 span, .mw-lead, .mw-journey li, .mw-quest li, .mw-facts li, .mw-launch';

export interface DropOptions {
  root: HTMLElement; canvas: HTMLCanvasElement; engine: MoonEngine;
  /** the student asked for less motion: the colours only fade in */ calm: boolean;
  done: () => void;
}

/** Plays once, then calls `done`. The answer stops it at any moment and cleans up. */
export function playDrop({ root, canvas, engine, calm, done }: DropOptions): () => void {
  const w = root.clientWidth, h = root.clientHeight, x = w * (w > 1000 ? 0.53 : 0.5), y = h * 0.45;
  const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 40, size = Math.max(30, Math.min(48, h * 0.065));
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5), g = canvas.getContext('2d');
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const hops: Animation[] = [], css = root.style;
  // the black-and-white sheet over the words (moon.css, .mw-ink): its own shape with a round hole in it, as wide as the wave
  const sheet = root.querySelector<HTMLElement>('.mw-ink'), wide = sheet?.offsetWidth ?? 0, slant = sheet && getComputedStyle(sheet).clipPath !== 'none' ? 44 : 0;
  const hole = (r: number) => {
    if (!sheet) return;
    let ring = '';
    for (let i = 0; i < 120; i++) { const q = (i / 60) * Math.PI, py = y + Math.sin(q) * r, px = Math.min(x + Math.cos(q) * r, wide - (slant * py) / h); ring += `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`; } // never past the slanted edge
    sheet.style.clipPath = `path(evenodd, "M0 0H${wide}L${wide - slant} ${h}H0Z${ring}Z")`;
  };
  let raf = 0, last = 0, t = 0, hit = false;

  const hop = () => {
    for (const el of root.querySelectorAll<HTMLElement>(FLOATS)) {
      const b = el.getBoundingClientRect(), away = Math.min(1, Math.hypot(b.left + b.width / 2 - x, b.top + b.height / 2 - y) / far), up = 13 * (1 - away * 0.5);
      hops.push(el.animate([{ transform: 'none' }, { transform: `translateY(${-up}px) rotate(-1.2deg)` }, { transform: `translateY(${up * 0.45}px) rotate(0.7deg)` }, { transform: 'none' }], { duration: 900, delay: WAVE * 1000 * (1 - (1 - away) ** (1 / EASE)), easing: 'ease-in-out' }));
    }
  };

  const drop = () => {
    const k = t / FALL, r = size * 0.62, cy = -size * 2 + (y + size * 2) * k * k, long = 1 + k * 0.35;
    g!.save(); g!.translate(x, cy); g!.scale(1 / Math.sqrt(long), long);
    g!.beginPath(); g!.moveTo(0, -r * 2.5); g!.bezierCurveTo(r * 0.35, -r * 1.35, r, -r * 0.75, r, 0); g!.arc(0, 0, r, 0, Math.PI); g!.bezierCurveTo(-r, -r * 0.75, -r * 0.35, -r * 1.35, 0, -r * 2.5); g!.closePath();
    const c = g!.createLinearGradient(0, -r * 2.2, 0, r); COLOURS.forEach((q, i) => c.addColorStop(i / 4, q));
    g!.fillStyle = c; g!.fill(); g!.lineWidth = 4; g!.lineJoin = 'round'; g!.strokeStyle = INK; g!.stroke();
    g!.beginPath(); g!.ellipse(-r * 0.4, -r * 0.05, r * 0.17, r * 0.36, 0.35, 0, Math.PI * 2); g!.fillStyle = '#fff'; g!.fill();
    g!.restore();
  };

  const waves = (age: number, reach: number) => {
    const u = Math.min(1, age / WAVE), fade = 1 - Math.max(0, u - 0.55) / 0.45;
    for (let i = COLOURS.length - 1; i >= 0; i--) {
      const r = reach - i * (25 + 26 * u), thick = i ? (23 - i * 2) * fade : 11 + 12 * fade; // the first ring is the edge of the colours
      if (r < 4 || thick < 1) continue;
      const swell = Math.min(9, r * 0.05);
      g!.beginPath();
      for (let k = 0; k <= 144; k++) { const a = (k / 144) * Math.PI * 2, q = r + Math.sin(a * 9 + age * 4 + i * 1.3) * swell; if (k) g!.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); else g!.moveTo(x + q, y); }
      g!.closePath(); g!.lineWidth = thick + 6; g!.strokeStyle = INK; g!.stroke(); g!.lineWidth = thick; g!.strokeStyle = COLOURS[i]; g!.stroke();
    }
    // small drops jump up from the place and fall back
    for (let i = 0; i < 11; i++) {
      const a = -Math.PI / 2 + ((i - 5) / 5) * 1.15, v = h * (0.75 + 0.3 * ((i * 7) % 5) / 5), px = x + Math.cos(a) * v * age, py = y + Math.sin(a) * v * age + h * 1.25 * age * age, r = size * (0.2 - 0.03 * (i % 3)) * (1 - age / 0.95);
      if (r <= 0.5) continue;
      g!.beginPath(); g!.arc(px, py, r, 0, Math.PI * 2); g!.fillStyle = COLOURS[i % 5]; g!.fill(); g!.lineWidth = 3; g!.strokeStyle = INK; g!.stroke();
    }
  };

  const frame = (now: number) => {
    // a slow computer gets a slower drop, never a cut one
    t += last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
    let end: number;
    if (calm) {
      const k = Math.min(1, t / 0.6); end = 1.1;
      css.setProperty('--ink', String(1 - k)); engine.colour(k);
    } else {
      end = FALL + WAVE + LOOK + AWAY;
      g?.clearRect(0, 0, w, h);
      if (t < FALL) { if (g) drop(); } else {
        const age = t - FALL, reach = far * (1 - (1 - Math.min(1, age / WAVE)) ** EASE);
        if (!hit) { hit = true; engine.plop(); hop(); }
        hole(reach); engine.wave(x, y, reach, age);
        if (g && age < WAVE) waves(age, reach);
        if (age >= WAVE) css.setProperty('--ink', '0');
        if (age >= WAVE + LOOK) root.dataset.leaving = '';
      }
    }
    if (t >= end) { done(); return; }
    raf = requestAnimationFrame(frame);
  };

  g?.scale(dpr, dpr);
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf); hops.forEach((a) => a.cancel());
    css.removeProperty('--ink'); if (sheet) sheet.style.clipPath = '';
    delete root.dataset.leaving;
  };
}
