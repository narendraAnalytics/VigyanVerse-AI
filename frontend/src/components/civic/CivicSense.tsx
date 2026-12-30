'use client';

// Civic Sense: its own page /civic-sense (CivicLeft = what it is + what the Constitution asks, CivicRight = the five games + the four
// groups of waste), reached from the green tab on the book's edge (components/library/LibraryTab.tsx). Words: lib/civic-copy.ts. Picture: LaneScene.tsx.
// Owner 2026-12-30: no white, black or blue letters here.
import { Rozha_One } from 'next/font/google';
import type { CSSProperties } from 'react';
import { clsx } from 'clsx';
import { Car, HandHeart, Lock, Recycle, Sprout, TrafficCone, type LucideIcon } from 'lucide-react';
import { usePreview } from '@/components/book/page-context';
import { CIVIC, type CivicIcon } from '@/lib/civic-copy';
import { LaneScene } from './LaneScene';
import './civic.css';

// the letters of Indian sign painters (Indian Type Foundry); only Civic Sense uses them
const sign = Rozha_One({ weight: '400', subsets: ['latin'], variable: '--cv-font', display: 'swap', preload: false });

const ICONS: Record<CivicIcon, LucideIcon> = { bins: Recycle, road: TrafficCone, space: Car, help: HandHeart, tree: Sprout };

export function CivicLeft() {
  const preview = usePreview();
  const { duties } = CIVIC;
  return (
    <div className={clsx('cv-page', sign.variable)}>
      <h1 data-page-heading tabIndex={-1} className="cv-title">{CIVIC.name}</h1>
      <div className={clsx('cv-lane cv-cover', !preview && 'is-clean')}>
        <LaneScene className="cv-scene" />
        <p>{CIVIC.motto}</p>
      </div>
      <p className="cv-what">{CIVIC.what}</p>
      <p>{CIVIC.why}</p>
      <section className="cv-duties">
        <h2>{duties.title}</h2>
        <p>{duties.intro}</p>
        <ul>{duties.list.map((d) => <li key={d.quote}><q>{d.quote}</q><span>{d.plain}</span></li>)}</ul>
      </section>
    </div>
  );
}

export function CivicRight() {
  const { waste } = CIVIC;
  return (
    <div className="cv-page">
      <section>
        <h2 className="cv-head">{CIVIC.gamesTitle}</h2>
        <p>{CIVIC.gamesIntro}</p>
        <ul className="cv-games">
          {CIVIC.games.map((g) => {
            const Icon = ICONS[g.icon];
            return (
              <li key={g.key} style={{ '--cv-c': g.colour } as CSSProperties}>
                <span className="cv-plate"><Icon aria-hidden /></span>
                <span><b>{g.name}</b><span className="cv-goal">{g.goal}</span><span className="cv-today"><u>{CIVIC.todayLabel}</u> {g.today}</span></span>
                {g.first ? <span className="cv-state is-first">Opens first</span> : <span className="cv-state"><Lock aria-hidden /> Coming soon</span>}
              </li>
            );
          })}
        </ul>
      </section>
      <section className="cv-waste">
        <h2>{waste.title}</h2>
        <p>{waste.intro}</p>
        <dl>{waste.list.map((w) => <div key={w.name}><dt>{w.name}</dt><dd>{w.text}</dd></div>)}</dl>
      </section>
    </div>
  );
}
