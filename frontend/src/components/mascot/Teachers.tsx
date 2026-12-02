'use client';

// Bindu's Class teachers (owner 2026-12-02: 2 female + 1 male): drawn in Bindu's style (thick ink outline, the same
// face, a gentle bob and blink). Bindu = a conical flask (Chemistry), Arjun = a light bulb (Physics), Tulsi = a leaf
// sprout (Biology). Still when reduced motion is on or on a turning leaf.
import { motion } from 'motion/react';
import { clsx } from 'clsx';
import { useReducedMotion } from '@/lib/device';
import { usePreview } from '@/components/book/page-context';
import { Bindu, type BinduMood } from './Bindu';
import type { TeacherId } from '@/lib/class-teachers';

function Face({ cx, cy, mood, still }: { cx: number; cy: number; mood: BinduMood; still: boolean }) {
  return (
    <g>
      <motion.g
        animate={still ? undefined : { scaleY: [1, 1, 0.1, 1, 1] }}
        transition={still ? undefined : { duration: 4.5, repeat: Infinity, times: [0, 0.9, 0.93, 0.96, 1] }}
        style={{ transformOrigin: `${cx}px ${cy}px` }}
      >
        {mood === 'cheer' ? (
          <>
            <path d={`M${cx - 19} ${cy} Q${cx - 14} ${cy - 6} ${cx - 9} ${cy}`} fill="none" stroke="#221e17" strokeWidth="3" strokeLinecap="round" />
            <path d={`M${cx + 9} ${cy} Q${cx + 14} ${cy - 6} ${cx + 19} ${cy}`} fill="none" stroke="#221e17" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx={cx - 14} cy={cy} r="4.5" fill="#221e17" />
            <circle cx={cx + 14} cy={cy} r="4.5" fill="#221e17" />
            <circle cx={cx - 12.5} cy={cy - 1.5} r="1.4" fill="#fff" />
            <circle cx={cx + 15.5} cy={cy - 1.5} r="1.4" fill="#fff" />
          </>
        )}
      </motion.g>
      <circle cx={cx - 22} cy={cy + 9} r="4" fill="#e8907a" opacity=".55" />
      <circle cx={cx + 22} cy={cy + 9} r="4" fill="#e8907a" opacity=".55" />
      {mood === 'thinking'
        ? <path d={`M${cx - 6} ${cy + 12} H${cx + 6}`} stroke="#221e17" strokeWidth="3" strokeLinecap="round" />
        : <path d={`M${cx - 8} ${cy + 10} Q${cx} ${cy + 18} ${cx + 8} ${cy + 10}`} fill="none" stroke="#221e17" strokeWidth="3" strokeLinecap="round" />}
    </g>
  );
}

function Bob({ size, className, children }: { size: number; className?: string; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const preview = usePreview();
  const still = reduced || preview;
  return (
    <motion.div className={clsx('relative inline-block', className)} style={{ width: size, height: size * 1.15 }}
      animate={still ? undefined : { y: [0, -6, 0] }} transition={still ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }} aria-hidden>
      {children}
    </motion.div>
  );
}

/** Arjun Sir (Physics): a light bulb with a warm glow. */
export function Arjun({ size = 120, mood = 'happy', className }: { size?: number; mood?: BinduMood; className?: string }) {
  const still = useReducedMotion() || usePreview();
  return (
    <Bob size={size} className={className}>
      <svg viewBox="0 0 120 138" width="100%" height="100%">
        <defs>
          <radialGradient id="arjun-glass" cx="0.4" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#fffbe8" />
            <stop offset="1" stopColor="#f6dc8a" />
          </radialGradient>
        </defs>
        <ellipse cx="60" cy="132" rx="30" ry="5" fill="rgba(34,30,23,.18)" />
        {/* glow rays */}
        <g stroke="#d9a23a" strokeWidth="3" strokeLinecap="round" opacity=".8">
          <path d="M14 30 L6 24" /><path d="M106 30 L114 24" /><path d="M8 62 H0" /><path d="M112 62 H120" />
        </g>
        {/* bulb */}
        <path d="M60 8 C30 8 16 32 20 56 C23 74 38 84 42 96 H78 C82 84 97 74 100 56 C104 32 90 8 60 8 Z"
          fill="url(#arjun-glass)" stroke="#221e17" strokeWidth="3" strokeLinejoin="round" />
        {/* filament */}
        <path d="M50 96 V84 Q54 78 58 84 Q62 90 66 84 Q70 78 70 84 V96" fill="none" stroke="#c9832a" strokeWidth="2.5" strokeLinecap="round" />
        {/* screw base */}
        <rect x="40" y="96" width="40" height="10" rx="3" fill="#9aa3ad" stroke="#221e17" strokeWidth="3" />
        <rect x="42" y="106" width="36" height="9" rx="3" fill="#828b95" stroke="#221e17" strokeWidth="3" />
        <path d="M50 115 Q60 126 70 115" fill="#5d646c" stroke="#221e17" strokeWidth="3" strokeLinejoin="round" />
        <Face cx={60} cy={48} mood={mood} still={still} />
      </svg>
    </Bob>
  );
}

/** Tulsi Ma'am (Biology): a leaf sprout in a little pot. */
export function Tulsi({ size = 120, mood = 'happy', className }: { size?: number; mood?: BinduMood; className?: string }) {
  const still = useReducedMotion() || usePreview();
  return (
    <Bob size={size} className={className}>
      <svg viewBox="0 0 120 138" width="100%" height="100%">
        <defs>
          <linearGradient id="tulsi-leaf" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#8fd08f" />
            <stop offset="1" stopColor="#3d7a45" />
          </linearGradient>
        </defs>
        <ellipse cx="60" cy="132" rx="34" ry="5" fill="rgba(34,30,23,.18)" />
        {/* two small leaves on the stem */}
        <path d="M60 96 Q40 92 32 78 Q50 76 60 90 Z" fill="#5fa866" stroke="#221e17" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M60 96 Q80 92 88 78 Q70 76 60 90 Z" fill="#5fa866" stroke="#221e17" strokeWidth="2.5" strokeLinejoin="round" />
        {/* the big leaf (the face) */}
        <path d="M60 6 C96 22 104 60 60 92 C16 60 24 22 60 6 Z" fill="url(#tulsi-leaf)" stroke="#221e17" strokeWidth="3" strokeLinejoin="round" />
        <path d="M60 14 V86" stroke="#2f6338" strokeWidth="2" opacity=".35" />
        {/* pot */}
        <path d="M34 100 H86 L80 128 H40 Z" fill="#c4651f" stroke="#221e17" strokeWidth="3" strokeLinejoin="round" />
        <rect x="30" y="96" width="60" height="9" rx="3" fill="#d9782d" stroke="#221e17" strokeWidth="3" />
        <g>
          <ellipse cx="60" cy="52" rx="30" ry="20" fill="#fdf8ec" opacity=".9" />
          <Face cx={60} cy={48} mood={mood} still={still} />
        </g>
      </svg>
    </Bob>
  );
}

/** The teacher's picture by id. */
export function TeacherAvatar({ teacher, size = 34, mood = 'happy', className }: { teacher: TeacherId; size?: number; mood?: BinduMood; className?: string }) {
  if (teacher === 'arjun') return <Arjun size={size} mood={mood} className={className} />;
  if (teacher === 'tulsi') return <Tulsi size={size} mood={mood} className={className} />;
  return <Bindu size={size} mood={mood} className={className} />;
}
