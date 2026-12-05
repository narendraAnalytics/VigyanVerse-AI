'use client';

// The Library before you enter: a scratchboard book (ink cover, paper cuts, one red ribbon, lamp-warm light) that
// reads itself in a 10 s loop (owner 2026-12-05): the cover swings open, warm light spills out, three pages turn from
// right to left (like the book in the library video), then the book closes again. The ribbon sways, dust drifts and the
// owl librarian on top blinks. `peek` (Enter hovered / focused) brightens the light. Pure CSS 3D + SVG: no video bytes
// until the student clicks Enter. Styles: library.css; prefers-reduced-motion = a still, closed book.
import { clsx } from 'clsx';
import './library.css';

const INK = '#16171b', PAPER = '#ede5cd', RED = '#c4332b';

/** A printed page: paper with lines of "text" cut in ink (seeded so every page looks a little different). */
function PageText({ seed, heading = false }: { seed: number; heading?: boolean }) {
  return (
    <svg viewBox="0 0 260 320" preserveAspectRatio="none" className="h-full w-full">
      <rect x="0" y="0" width="260" height="320" fill={PAPER} />
      {heading && <line x1="28" x2="150" y1="40" y2="40" stroke={INK} strokeWidth="5" />}
      {Array.from({ length: heading ? 19 : 21 }, (_, i) => {
        const y = (heading ? 64 : 36) + i * 12.5, w = (i * 37 + seed * 53) % 60;
        return <line key={i} x1="28" x2={(i + seed) % 7 === 6 ? 120 : 232 - w * 0.4} y1={y} y2={y} stroke={INK} strokeWidth="1.6" strokeDasharray={`${16 + ((i + seed) * 7) % 28} 6 ${9 + ((i * seed + 3) * 5) % 20} 5`} opacity=".6" />;
      })}
      <text x="130" y="306" textAnchor="middle" fill={INK} opacity=".55" style={{ font: 'italic 10px var(--font-display)' }}>{seed}</text>
    </svg>
  );
}

export function ClosedBook({ peek = false, className }: { peek?: boolean; className?: string }) {
  return (
    <div className={clsx('lib-book', peek && 'lib-book-peek', className)} aria-hidden>
     <div className="lib-shift">
      <div className="lib-shadow" />
      <div className="lib-pages"><PageText seed={7} /></div>
      <div className="lib-glow" />
      {Array.from({ length: 7 }, (_, i) => <span key={i} className="lib-mote" style={{ ['--i' as string]: i }} />)}

      {/* three leaves, turned one after another (front = right-hand page, back = left-hand page once turned) */}
      {[3, 2, 1].map((n) => (
        <div key={n} className={`lib-leaf lib-leaf-${n}`}>
          <div className="lib-face"><PageText seed={n * 2 - 1} heading={n === 1} /></div>
          <div className="lib-face lib-face-back"><PageText seed={n * 2} heading={n === 2} /></div>
        </div>
      ))}

      <div className="lib-cover">
       <div className="lib-face">
        <svg viewBox="0 0 270 330" className="h-full w-full">
          <rect x="0" y="0" width="270" height="330" rx="6" fill={INK} />
          {/* cut border, double */}
          <rect x="14" y="14" width="242" height="302" rx="3" fill="none" stroke={PAPER} strokeWidth="3" />
          <rect x="22" y="22" width="226" height="286" rx="2" fill="none" stroke={PAPER} strokeWidth="1.2" strokeDasharray="9 4" />
          {/* corner cuts */}
          {[[30, 30, 1, 1], [240, 30, -1, 1], [30, 300, 1, -1], [240, 300, -1, -1]].map(([x, y, sx, sy], i) => (
            <path key={i} d={`M${x} ${y + sy * 16} Q${x} ${y} ${x + sx * 16} ${y}`} fill="none" stroke={PAPER} strokeWidth="2.4" />
          ))}
          {/* night sky window: crescent + stab stars + horizontal knife cuts */}
          <path d="M135 62 a46 46 0 0 1 46 46 v38 h-92 v-38 a46 46 0 0 1 46 -46z" fill="none" stroke={PAPER} strokeWidth="2.2" />
          {[90, 100, 110, 122, 134].map((y, i) => (
            <line key={y} x1={98 + (i % 2) * 8} x2={172 - (i % 3) * 10} y1={y} y2={y} stroke={PAPER} strokeWidth="1.4" strokeDasharray={`${14 + i * 4} 7`} />
          ))}
          <path d="M158 76 a10 10 0 1 0 8 15 a8 8 0 1 1 -8 -15z" fill={PAPER} />
          {[[112, 78], [124, 70], [146, 84], [104, 92]].map(([x, y], i) => <rect key={i} x={x} y={y} width="2.6" height="2.6" fill={PAPER} />)}
          {/* title */}
          <text x="135" y="186" textAnchor="middle" fill={PAPER} style={{ font: '700 23px var(--font-display)', letterSpacing: '.5px' }}>VigyanVerse AI</text>
          <line x1="70" x2="200" y1="200" y2="200" stroke={PAPER} strokeWidth="1.4" />
          <text x="135" y="224" textAnchor="middle" fill={PAPER} textLength="176" lengthAdjust="spacingAndGlyphs" style={{ font: '600 13.5px var(--font-display)' }}>KNOWLEDGE LIBRARY</text>
          <text x="135" y="250" textAnchor="middle" fill={PAPER} opacity=".85" style={{ font: 'italic 12px var(--font-display)' }}>Ask · Discover · Learn</text>
          {/* a few knife chips */}
          {[[48, 270, 70, 268], [196, 276, 222, 274], [60, 58, 78, 60]].map(([a, b, c, d], i) => (
            <line key={i} x1={a} y1={b} x2={c} y2={d} stroke={PAPER} strokeWidth="1.6" strokeLinecap="round" />
          ))}
        </svg>
        <span className="lib-spine" />
       </div>
       {/* inside of the cover: the endpaper with a small bookplate */}
       <div className="lib-face lib-face-back lib-endpaper">
         <div className="lib-plate">
           <span>Ex libris</span>
           <strong>VigyanVerse AI</strong>
           <span>Knowledge Library</span>
         </div>
       </div>
      </div>

      {/* the one red: the bookmark ribbon, hanging from between the pages */}
      <svg viewBox="0 0 20 90" className="lib-ribbon"><path d="M3 0 H17 V86 L10 76 L3 86 Z" fill={RED} /></svg>

      <Owl />
     </div>
    </div>
  );
}

/** The librarian: a pale owl with spectacles (same character as in the library video). */
export function Owl({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 112" className={clsx('lib-owl', className)}>
      <g stroke={INK} strokeWidth="3" strokeLinejoin="round">
        <path d="M24 30 L20 8 L38 24 Z" fill={PAPER} />
        <path d="M76 30 L80 8 L62 24 Z" fill={PAPER} />
        <ellipse cx="50" cy="74" rx="30" ry="34" fill={PAPER} />
        <ellipse cx="50" cy="38" rx="29" ry="25" fill={PAPER} />
      </g>
      {/* breast chevrons */}
      {[[40, 78], [52, 78], [64, 78], [46, 88], [58, 88], [52, 97]].map(([x, y], i) => (
        <path key={i} d={`M${x - 4} ${y} L${x} ${y + 4} L${x + 4} ${y}`} fill="none" stroke={INK} strokeWidth="1.6" />
      ))}
      {/* wings */}
      <path d="M22 66 Q18 86 30 102" fill="none" stroke={INK} strokeWidth="2.2" />
      <path d="M78 66 Q82 86 70 102" fill="none" stroke={INK} strokeWidth="2.2" />
      {/* eyes behind spectacles */}
      {[39, 61].map((x) => (
        <g key={x}>
          <circle cx={x} cy="38" r="9.5" fill={PAPER} stroke={INK} strokeWidth="3" />
          <circle cx={x} cy="38.5" r="4.2" fill={INK} />
          <rect x={x - 2.6} y="35" width="1.8" height="1.8" fill={PAPER} />
          <circle className="lib-lid" cx={x} cy="38" r="8.2" fill={INK} />
        </g>
      ))}
      <path d="M48.5 35 Q50 32 51.5 35" fill="none" stroke={INK} strokeWidth="2" />
      <path d="M46 47 L54 47 L50 55 Z" fill={INK} />
      {/* talons */}
      {[42, 58].map((x) => <path key={x} d={`M${x - 5} 108 l3 -5 l2 5 l2 -5 l3 5`} fill="none" stroke={INK} strokeWidth="2" />)}
    </svg>
  );
}
