// The picture of Civic Sense: a morning lane in India, drawn in code. The city wall carries the words (the caller lays them on
// the wall); white Warli figures walk along its red band. Three pieces of litter hop into their bins once
// when the picture has `is-clean` (civic.css). No faces, no real place.
import { useId } from 'react';

const C = {
  wall: '#efab35', wallLight: '#f8c258', geru: '#a23a1f', geruDeep: '#812a14', lime: '#ffe9a8', marigold: '#f4a620',
  neem: '#5b8a3a', neemLight: '#7fa94b', neemDeep: '#3c662c', bark: '#6b4a36', road: '#5b5162', roadDeep: '#4c4354',
};

/** The four bins, left to right: wet, dry, sanitary, special care. The colours come from news reports; no official page confirms them yet. */
const BINS = [['#3f9a45', '#2c7433'], ['#2f77c4', '#205a99'], ['#cf3f36', '#a02a24'], ['#3a3740', '#232127']] as const;
const BIN_X = [522, 566, 610, 654];

/** The leaves in one tile of the tree: x, y, turn, size, light or dark. Uneven on purpose. */
const LEAVES: [number, number, number, number, 0 | 1][] = [[8, 9, 20, 1, 1], [24, 6, -40, 0.8, 0], [43, 11, 65, 1.1, 1], [54, 24, -15, 0.8, 0], [33, 22, 10, 0.9, 1], [14, 27, 80, 0.8, 0], [7, 43, -30, 1.1, 1], [27, 40, 35, 1, 0], [42, 36, -60, 0.7, 1], [51, 45, 15, 1, 1], [20, 48, 0, 0.7, 1]];

/** One Warli figure: two triangles, a round head, thin arms and legs. `step` = which leg goes forward. */
function Warli({ x, step, small }: { x: number; step: boolean; small?: boolean }) {
  return (
    <g transform={`translate(${x} ${small ? 295 : 294}) scale(${small ? 0.7 : 1})`} stroke={C.lime} strokeWidth={1.7} strokeLinecap="round" fill="none">
      <circle cx={0} cy={-36} r={3.7} fill={C.lime} stroke="none" />
      <path d="M-7 -30 H7 L0 -20 Z M0 -20 L6 -11 H-6 Z" fill={C.lime} stroke="none" />
      <path d={step ? 'M-3 -11 L-8 -5 L-6 0 M3 -11 L5 -5 L10 -1' : 'M-3 -11 L-5 -5 L-10 -1 M3 -11 L8 -5 L6 0'} />
      <path d="M-7 -30 L-13 -24 L-18 -28 M7 -30 L13 -24 L18 -28" />
    </g>
  );
}

function Bin({ x, colour, deep }: { x: number; colour: string; deep: string }) {
  return (
    <g transform={`translate(${x} 0)`}>
      <ellipse cx={18} cy={322} rx={21} ry={3.5} fill="#000" opacity={0.2} />
      <path d="M2 270 H34 L31 321 H5 Z" fill={colour} />
      <path d="M24 270 H34 L31 321 H22 Z" fill={deep} opacity={0.6} />
      <path d="M9 279 L10.5 313 M16 279 V313" stroke="#fff" strokeOpacity={0.28} strokeWidth={2} strokeLinecap="round" />
      <g className="cv-lid"><path d="M-1 270 Q0 262 8 261 H28 Q36 262 37 270 Z" fill={deep} /><rect x={13} y={257.5} width={10} height={4.5} rx={2} fill={deep} /></g>
    </g>
  );
}

function Tree({ leaf }: { leaf: string }) {
  return (
    <g>
      <path d="M884 322 C892 262 886 206 868 150 L884 144 C892 170 899 182 903 194 C908 172 920 150 936 132 L948 140 C928 172 922 214 924 252 C925 284 930 306 938 322 Z" fill={C.bark} />
      <path d="M905 200 C901 246 903 290 899 320 M914 214 C912 254 916 292 921 318" stroke="#4d3324" strokeWidth={2.4} fill="none" opacity={0.6} strokeLinecap="round" />
      {/* the lime-washed foot of a street tree */}
      <path d="M887.500 294 C886.500 304 885.500 313 884 322 H938 C934 312 931 303 929.500 294 Z" fill={C.lime} /><path d="M887.500 294 H929.500 L930.500 300 H887 Z" fill={C.geru} />
      <g className="cv-leaves">
        <g fill={C.neemDeep}><circle cx={806} cy={72} r={42} /><circle cx={862} cy={104} r={52} /><circle cx={938} cy={100} r={58} /><circle cx={890} cy={30} r={70} /></g>
        <g fill={C.neem}><circle cx={800} cy={52} r={38} /><circle cx={852} cy={78} r={46} /><circle cx={930} cy={72} r={54} /><circle cx={880} cy={12} r={64} /></g>
        <g fill={C.neemLight} opacity={0.75}><circle cx={794} cy={38} r={22} /><circle cx={846} cy={52} r={26} /><circle cx={916} cy={42} r={32} /></g>
        <g fill={`url(#${leaf})`}><circle cx={806} cy={66} r={46} /><circle cx={862} cy={92} r={58} /><circle cx={936} cy={88} r={64} /><circle cx={886} cy={20} r={72} /></g>
      </g>
    </g>
  );
}

function ChaiStall() {
  return (
    <g>
      <ellipse cx={776} cy={323} rx={78} ry={5} fill="#000" opacity={0.2} />
      <path d="M714 180 V262 M836 180 V262" stroke="#7a5333" strokeWidth={5} />
      <rect x={716} y={196} width={118} height={62} fill="#0e3c3a" opacity={0.45} />
      <path d="M724 220 H828" stroke="#8a5f3a" strokeWidth={4} />
      {/* jars of biscuits on the shelf */}
      {[734, 756, 778].map((x, i) => <g key={x}><rect x={x} y={201} width={15} height={17} rx={3} fill={['#e9b765', '#d98246', '#f0d08c'][i]} /><rect x={x + 1} y={198} width={13} height={4} rx={1.500} fill="#b9382a" /></g>)}
      {/* stove, kettle, glasses of tea */}
      <rect x={722} y={250} width={34} height={8} rx={2} fill="#3a3740" />
      <path d="M726 250 Q723 232 739 230 Q755 232 752 250 Z" fill="#c9ccd2" /><path d="M752 243 L763 234" stroke="#c9ccd2" strokeWidth={5} strokeLinecap="round" /><path d="M728 233 Q739 214 750 233" stroke="#8e929b" strokeWidth={2.600} fill="none" /><rect x={735} y={226} width={8} height={5} rx={2} fill="#8e929b" />
      {[776, 790, 804].map((x) => <path key={x} d={`M${x} 244 H${x + 9} L${x + 7.500} 257 H${x + 1.500} Z`} fill="#b86a2c" stroke="#ffe9c4" strokeWidth={1.400} />)}
      <g className="cv-steam" stroke="#fff7e2" strokeWidth={2.600} strokeLinecap="round" fill="none"><path d="M762 228 q-5 -7 0 -13 t0 -13" /><path d="M781 239 q-3 -5 0 -9" /><path d="M795 239 q-3 -5 0 -9" /></g>
      {/* the cart, painted like a truck board */}
      <rect x={704} y={257} width={142} height={8} rx={2} fill="#7a5333" />
      <path d="M709 265 H841 V304 H709 Z" fill={C.marigold} /><path d="M715 270 H835 V299 H715 Z" fill={C.geru} />
      <path d="M724 284.500 l6 -7 l6 7 l-6 7 Z M814 284.500 l6 -7 l6 7 l-6 7 Z" fill={C.marigold} />
      <text x={775} y={292} textAnchor="middle" className="cv-sign" fontSize={23} fill={C.lime}>Chai</text>
      {[732, 818].map((x) => <g key={x}><circle cx={x} cy={309} r={13} fill="#3a3037" /><circle cx={x} cy={309} r={8} fill="none" stroke="#d9b98a" strokeWidth={2} /><path d={`M${x - 8} 309 h16 M${x} 301 v16`} stroke="#d9b98a" strokeWidth={1.600} /></g>)}
      {/* striped cloth roof */}
      {Array.from({ length: 8 }, (_, i) => <path key={i} d={`M${712 + i * 16} 160 H${728 + i * 16} L${731 + (i - 0.5) * 18} 186 a9 8 0 0 1 -18 0 Z`} fill={i % 2 ? C.lime : '#d2542c'} />)}
      <rect x={709} y={155} width={134} height={7} rx={3} fill="#7a5333" />
    </g>
  );
}

function Auto() {
  return (
    <g>
      <ellipse cx={414} cy={385} rx={72} ry={6} fill="#000" opacity={0.25} />
      {/* yellow hood, green body: the auto of most Indian towns */}
      <path d="M352 326 C352 296 358 284 376 283 H438 C454 284 463 304 470 330 L462 332 H352 Z" fill="#f6b91f" />
      <path d="M376 283 H438 C446 283.500 451 289 456 298 H354.500 C358 287 364 283.500 376 283 Z" fill="#ffd257" />
      <path d="M391 302 H424 V350 H391 Z" fill="#2a2a33" /><path d="M396 330 H420 V340 H396 Z" fill="#8c3b2a" />
      <path d="M432 302 H452 C457 311 460 320 462 330 H432 Z" fill="#cfe8e6" /><path d="M438 304 L447 304 L440 328 H434 Z" fill="#fff" opacity={0.6} />
      <path d="M362 303 H384 V326 H360 C360 316 360.500 309 362 303 Z" fill="#2a2a33" />
      <path d="M348 326 H391 V350 H424 V330 H466 C478 334 484 346 485 362 H470 A16 16 0 0 0 438 366 H392 A17 17 0 0 0 358 366 H348 Z" fill="#2c7a43" />
      <path d="M348 338 H391 M424 342 H480" stroke={C.marigold} strokeWidth={3.500} />
      <circle cx={479} cy={345} r={5} fill="#fff1b8" stroke="#1d5730" strokeWidth={2} />
      {[375, 454].map((x) => <g key={x}><circle cx={x} cy={369} r={14.500} fill="#25222b" /><circle cx={x} cy={369} r={6.500} fill="#c9ccd2" /><circle cx={x} cy={369} r={2.400} fill="#5b5162" /></g>)}
    </g>
  );
}

export function LaneScene({ className }: { className?: string }) {
  const id = useId(), sky = `${id}s`, wall = `${id}w`, leaf = `${id}l`, road = `${id}r`;
  return (
    <svg className={className} viewBox="0 0 960 400" preserveAspectRatio="xMaxYMax slice" aria-hidden focusable="false">
      <defs>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9fd3da" /><stop offset="1" stopColor="#ffe3ad" /></linearGradient>
        <linearGradient id={wall} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={C.wall} /><stop offset="0.62" stopColor={C.wallLight} /><stop offset="1" stopColor={C.wall} /></linearGradient>
        <linearGradient id={road} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={C.road} /><stop offset="1" stopColor={C.roadDeep} /></linearGradient>
        <pattern id={leaf} width="61" height="53" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          {LEAVES.map(([x, y, turn, size, light]) => <path key={`${x}-${y}`} d="M-5 0 q5 -4.500 10 0 q-5 4.500 -10 0 Z" transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`} fill={light ? '#b3cf6e' : '#2f5524'} opacity={light ? 0.5 : 0.4} />)}
        </pattern>
      </defs>

      {/* morning sky and the roofs behind the wall */}
      <rect width="960" height="80" fill={`url(#${sky})`} />
      <circle cx="604" cy="50" r="23" fill="#fff6d2" />
      <g>
        <path d="M0 40 H92 V80 H0 Z" fill="#e2a27c" /><path d="M92 26 H188 V80 H92 Z" fill="#f0c57e" /><path d="M188 46 H300 V80 H188 Z" fill="#d98d86" /><path d="M300 32 H392 V80 H300 Z" fill="#efb27a" /><path d="M392 48 H520 V80 H392 Z" fill="#c9b08f" /><path d="M640 36 H760 V80 H640 Z" fill="#e2a27c" />
        <path d="M0 40 H92 M92 26 H188 M188 46 H300 M300 32 H392 M392 48 H520 M640 36 H760" stroke="#fff0cf" strokeWidth="3" opacity="0.7" />
        <g fill="#2b2a33"><path d="M112 25 V11 q0 -4 13 -4 t13 4 V25 Z" /><path d="M330 31 V17 q0 -4 13 -4 t13 4 V31 Z" /></g>
        <path d="M206 45 V24 M284 45 V24 M206 26 Q245 33 284 26" stroke="#6b4a36" strokeWidth="1.800" fill="none" />
        <path d="M214 28 h13 v13 h-13 Z" fill="#d2542c" /><path d="M233 30 h16 v11 h-16 Z" fill="#fff3d3" /><path d="M256 29 h12 v14 h-12 Z" fill="#2f77c4" />
      </g>

      {/* the wall: lime wash, worn a little, with a red band for the Warli figures */}
      <rect y="70" width="960" height="232" fill={`url(#${wall})`} />
      <rect y="62" width="960" height="11" fill="#d9c69e" /><rect y="73" width="960" height="4" fill="#000" opacity="0.18" />
      <rect y="248" width="960" height="54" fill={C.geru} /><rect y="293" width="960" height="9" fill={C.geruDeep} opacity="0.55" />
      <path d="M0 247 H960" stroke={C.lime} strokeWidth="3" />
      {Array.from({ length: 14 }, (_, i) => <Warli key={i} x={26 + i * 36} step={i % 2 === 0} small={i % 5 === 3} />)}
      {/* shade of the tree on the wall */}
      <g fill="#8a4a10" opacity="0.2"><ellipse cx="742" cy="118" rx="70" ry="34" /><ellipse cx="812" cy="160" rx="92" ry="40" /><ellipse cx="700" cy="150" rx="34" ry="16" /></g>

      {/* footpath, painted kerb, road with a crossing */}
      <rect y="302" width="960" height="22" fill="#cdb996" /><path d="M0 303 H960" stroke="#8d7a5c" strokeWidth="2" opacity="0.6" />
      <path d="M60 304 l-10 19 M180 304 l-8 19 M300 304 l-6 19 M420 304 l-3 19 M540 304 v19 M690 304 l4 19 M860 304 l8 19" stroke="#a8936f" strokeWidth="1.500" />
      <rect y="338" width="960" height="62" fill={`url(#${road})`} />
      {Array.from({ length: 24 }, (_, i) => <rect key={i} x={i * 40} y="324" width="40" height="14" fill={i % 2 ? '#fff0c2' : '#2b2830'} />)}
      <path d="M0 338.500 H960" stroke="#000" strokeWidth="3" opacity="0.25" />
      <g fill="#f3ead8" opacity="0.92">{[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${742 + i * 38} 344 h20 l${6 + i * 3} 56 h-24 Z`} />)}</g>

      <Tree leaf={leaf} />
      <ChaiStall />
      {BINS.map(([colour, deep], i) => <Bin key={colour} x={BIN_X[i]} colour={colour} deep={deep} />)}
      <Auto />

      {/* litter: banana peel -> wet, bottle -> dry, bulb -> special care. The outer group goes sideways, the inner one hops. */}
      <g className="cv-bit is-1"><g>
        <path d="M534 372 q-13 2 -17 -7 q9 2 13 -4 q-1 -9 6 -10 q5 3 3 10 q7 5 15 1 q-2 10 -14 9 q-1 7 -7 8 q-2 -4 1 -7 Z" fill="#f7cf3c" stroke="#a87a12" strokeWidth="1.400" />
      </g></g>
      <g className="cv-bit is-2"><g>
        <path d="M590 366 h20 q4 0 6 3 h6 v6 h-6 q-2 3 -6 3 h-20 q-4 -6 0 -12 Z" fill="#bfe6ee" stroke="#5a9fb0" strokeWidth="1.500" /><rect x="596" y="366" width="9" height="12" fill="#e4572e" /><rect x="621" y="368" width="4" height="8" rx="1" fill="#2f77c4" />
      </g></g>
      <g className="cv-bit is-3"><g>
        <circle cx="668" cy="364" r="9" fill="#fff3c0" stroke="#b9974a" strokeWidth="1.500" /><path d="M664 364 l3 3 l3 -5 l3 3" stroke="#b9974a" strokeWidth="1.200" fill="none" /><path d="M675 369 l7 5 l-4 5 l-7 -4 Z" fill="#8e929b" />
      </g></g>
    </svg>
  );
}
