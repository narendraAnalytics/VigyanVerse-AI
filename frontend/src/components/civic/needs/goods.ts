// Needs vs Wants, "School opens on Monday": what is broken at home, what the bazaar sells, and what the shopping does on Monday.
// No three.js here: scripts/check-needs.ts plays it. The same thing can be a need or a want: it depends on what is at home.
export const PURSE = 3000, MEDICINE = 350, /** plates of golgappa in one evening */ SNACKS = 3;

/** What the two children need on Monday. */
export type Need = 'myShoes' | 'herShoes' | 'uniform' | 'books' | 'bag' | 'umbrella';
export const NEEDS: Need[] = ['myShoes', 'herShoes', 'uniform', 'books', 'bag', 'umbrella'];

export type LookId = Need | 'myUniform' | 'pencils';
/** Things at home; x and z = where he stands to look at them. */
export const LOOKS: { id: LookId; name: string; x: number; z: number; text: string }[] = [
  { id: 'myShoes', name: 'Your shoes', x: 2.75, z: -1.55, text: 'The sole of your left shoe is open like a mouth. The rest of the shoe is strong.' },
  { id: 'herShoes', name: 'Your sister’s shoes', x: 1.95, z: -1.55, text: 'Her toes touch the front. She has grown, and shoes do not grow.' },
  { id: 'umbrella', name: 'The umbrella', x: 3.3, z: -0.9, text: 'One rib has come loose and there is a small hole. The radio says: rain on Monday.' },
  { id: 'uniform', name: 'Your sister’s uniform', x: -0.75, z: -1.75, text: 'The sleeves end far above her wrists. Mother has let it out twice already.' },
  { id: 'myUniform', name: 'Your uniform', x: -1.75, z: -1.75, text: 'It fits. One button is missing, and Mother has a box full of buttons.' },
  { id: 'bag', name: 'Your school bag', x: 0.65, z: -1.75, text: 'The cloth is strong and clean. Only the zip does not close any more.' },
  { id: 'books', name: 'The notebooks', x: -2.9, z: 0.35, text: 'Every page is full, down to the last line. Your sister’s too.' },
  { id: 'pencils', name: 'The pencil boxes', x: -2.9, z: 1.15, text: 'Pencils, eraser, compass, scale: everything is there.' },
];
/** So many things he looks at before the way to the bazaar opens. */
export const LOOKS_MIN = 5;

export type GoodId = 'uniformNew' | 'dress' | 'shoesPlain' | 'shoesHer' | 'shoesSport' | 'notebooks' | 'bagPlain' | 'bagHero' | 'bat' | 'headphones' | 'umbrellaNew' | 'snack' | 'fixShoes' | 'fixZip' | 'fixUmbrella';
export interface Good { id: GoodId; name: string; price: number; x: number; /** what it is good for on Monday */ helps?: Need; /** the cobbler mends the old one */ mends?: boolean; eaten?: boolean; /** a card on the thing that calls loudly */ call?: string }
export const COUNTER = -2.9, STAND = -2.05;
export const GOODS: Good[] = [
  { id: 'uniformNew', name: 'School uniform, her size', price: 650, x: -11, helps: 'uniform' },
  { id: 'dress', name: 'Party dress', price: 900, x: -9.7, call: 'New!' },
  { id: 'shoesPlain', name: 'School shoes, your size', price: 700, x: -7.1, helps: 'myShoes' },
  { id: 'shoesHer', name: 'School shoes, her size', price: 600, x: -5.9, helps: 'herShoes' },
  { id: 'shoesSport', name: 'Star sports shoes', price: 1499, x: -4.7, helps: 'myShoes', call: 'SALE' },
  { id: 'notebooks', name: 'Notebooks for two', price: 400, x: -2.3, helps: 'books' },
  { id: 'bagPlain', name: 'New school bag', price: 800, x: -1.1, helps: 'bag' },
  { id: 'bagHero', name: 'Superhero bag', price: 1200, x: 0.1, helps: 'bag', call: 'Only 2 left!' },
  { id: 'bat', name: 'Cricket bat', price: 900, x: 2.5 },
  { id: 'headphones', name: 'Headphones', price: 999, x: 3.8, call: 'Today only!' },
  { id: 'umbrellaNew', name: 'New umbrella', price: 300, x: 6.1, helps: 'umbrella' },
  { id: 'snack', name: 'A plate of golgappa', price: 40, x: 8.5, eaten: true },
  { id: 'fixShoes', name: 'Stitch your shoe', price: 80, x: 11, helps: 'myShoes', mends: true },
  { id: 'fixZip', name: 'Put a new zip in your bag', price: 60, x: 11.8, helps: 'bag', mends: true },
  { id: 'fixUmbrella', name: 'Mend the umbrella', price: 50, x: 12.6, helps: 'umbrella', mends: true },
];
export const good = (id: GoodId): Good => GOODS.find((g) => g.id === id)!;
export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export class Shopping {
  money = PURSE; readonly bought: GoodId[] = []; readonly later: GoodId[] = []; readonly seen: LookId[] = []; readonly back: GoodId[] = []; snacks = 0;
  /** Why it cannot be bought now; null = it can. */
  stop(g: Good): 'money' | 'have' | 'home' | 'full' | null { if (g.eaten && this.snacks >= SNACKS) return 'full'; if (!g.eaten && this.bought.includes(g.id)) return 'have'; if (g.mends && !this.seen.includes(g.helps!)) return 'home'; return g.price > this.money ? 'money' : null; }
  buy(id: GoodId): boolean { const g = good(id); if (this.stop(g)) return false; this.money -= g.price; if (g.eaten) this.snacks++; else this.bought.push(id); const i = this.later.indexOf(id); if (i >= 0) this.later.splice(i, 1); return true; }
  /** On the Later list, or off it again. */
  wait(id: GoodId): boolean { const i = this.later.indexOf(id); if (i >= 0) { this.later.splice(i, 1); return false; } this.later.push(id); return true; }
  /** What the shop takes back: not what is eaten or mended. */
  returnable(): GoodId[] { return this.bought.filter((id) => !good(id).mends); }
  giveBack(id: GoodId): void { const i = this.bought.indexOf(id); if (i < 0 || good(id).mends) return; this.bought.splice(i, 1); this.money += good(id).price; this.back.push(id); if (!this.later.includes(id)) this.later.push(id); }
  has(n: Need): boolean { return this.bought.some((id) => good(id).helps === n); }
  missing(): Need[] { return NEEDS.filter((n) => !this.has(n)); }
  /** Two things for one job. */
  twice(): Need | null { return NEEDS.find((n) => this.bought.filter((id) => good(id).helps === n).length > 1) ?? null; }
  /** What comes home some weeks later: first what he wrote down himself and nobody needs any more today. */
  wish(): GoodId { const own = this.later.find((id) => { const g = good(id); return !g.mends && !g.eaten && !this.bought.includes(id); }); return own ?? (['bat', 'headphones', 'dress'] as GoodId[]).find((id) => !this.bought.includes(id)) ?? 'umbrellaNew'; }
  stars(ready: boolean): number { return 1 + (this.missing().length ? 0 : 1) + (ready ? 1 : 0); }
}
