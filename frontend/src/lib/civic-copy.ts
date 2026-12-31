// Civic Sense (owner 2026-12-30): the words of its page, shared by the book page (components/civic/CivicSense.tsx) and the server
// HTML copy (app/civic-sense/page.tsx). No 'use client' here: a server component must read the real object.
// Sources: duties = Article 51A of the Constitution (Government of India); waste = Solid Waste Management Rules 2026 (in force
// since 1 April 2026; the examples are from a district government page, sepahijala.nic.in).
// Bin colours (used in game 1): wet green, dry blue, sanitary red, special black = Coimbatore district, coimbatore.nic.in/swm.
export type CivicIcon = 'bins' | 'road' | 'space' | 'basket' | 'help';
export interface CivicGame { key: string; name: string; goal: string; /** a habit for real life, never a game's answer */ today: string; icon: CivicIcon; colour: string; /** can be played: the id of its mission (lib/cell-rescue-store.ts) */ mission?: number }

export const CIVIC = {
  name: 'Civic Sense',
  motto: 'Small actions, better India.',
  what: 'Civic sense is the care you show for people you do not know, and for places that belong to everyone.',
  why: 'A clean street, a safe crossing and a quiet hospital are not made by rules alone. They are made by people like you, every day.',
  duties: {
    title: 'Our Constitution asks for it',
    intro: 'Article 51A lists the duties of every citizen of India. Three of them are about civic sense:',
    list: [
      { quote: 'to safeguard public property and to abjure violence', plain: 'Look after what belongs to everyone, and never use violence.' },
      { quote: 'to protect and improve the natural environment including forests, lakes, rivers and wild life, and to have compassion for living creatures', plain: 'Take care of nature, and be kind to animals.' },
      { quote: 'to promote harmony and the spirit of common brotherhood amongst all the people of India', plain: 'Live together in peace, whatever our religion, language or region.' },
    ],
  },
  waste: {
    title: 'New in India since 1 April 2026',
    intro: 'The new rules ask every home to sort its waste into four groups:',
    list: [
      { name: 'Wet', text: 'food and other waste that rots' },
      { name: 'Dry', text: 'paper, plastic, glass, metal' },
      { name: 'Sanitary', text: 'diapers, sanitary napkins' },
      { name: 'Special care', text: 'batteries, bulbs, medicines, paint tins' },
    ],
  },
  city: {
    name: 'Clean City Mission',
    story: 'The garbage truck is on its way, and the lane is not ready. Can you make it clean, and make it stay clean?',
    alt: 'A student in a red cap walks through a colourful Indian lane with a shop, a chai stall, a green and yellow auto and strings of flags',
    facts: 'Free, no sign-in needed. About 8 minutes. Best on a laptop with a keyboard.',
  },
  road: {
    name: 'Road Safety Hero',
    story: 'Four roads lie between your door and the school gate. The drivers are busy. Can they see you, and can you see them?',
    alt: 'A student in a blue shirt with an orange school bag stands at the edge of a busy Indian road with a painted truck, autos, scooters and shops',
    facts: 'Free, no sign-in needed. About 6 minutes. Best on a laptop with a keyboard.',
  },
  space: {
    name: 'Respect Their Space',
    story: 'A famous cricketer is on holiday with his family, and people have found them. You are one of the fans. What will the people beside you copy from you?',
    alt: 'A crowd with raised phones stands around a white family car on an Indian street, and a student in a green shirt stands behind them',
    facts: 'Free, with your student sign-in. About 6 minutes. Best on a laptop with a keyboard.',
  },
  needs: {
    name: 'Needs vs Wants',
    story: 'School opens on Monday. Your parents give you ₹3,000 for you and your little sister, and the evening bazaar is full of lights. What comes home in your bag?',
    alt: 'A boy and his little sister stand in an evening bazaar with lamps, in front of shops with shoes, school bags and uniforms',
    facts: 'Free, with your student sign-in. About 6 minutes. Best on a laptop with a keyboard.',
  },
  help: {
    name: 'Community Helper',
    story: 'A heavy bag, a blocked ramp, a white cane, a boy who is alone. Four people on your street could use some help. But which help? Only they can tell you.',
    alt: 'A student with a red school bag stands on a sunny Indian street with a bank, a tea stall and trees, and talks to a woman in a wheelchair',
    facts: 'Free, with your student sign-in. About 6 minutes. Best on a laptop with a keyboard.',
  },
  gamesTitle: 'The five games',
  gamesIntro: 'You walk through an Indian street and you choose what to do. The street shows you what happens. The games are free and never change your marks.',
  todayLabel: 'Start today:',
  games: [
    { key: 'clean-city', name: 'Clean City Mission', goal: 'Clean a lane before the garbage truck comes, and find out why one corner is always dirty.', today: 'keep your wrapper until you find a bin.', icon: 'bins', colour: '#2c7433', mission: 7 },
    { key: 'road-safety', name: 'Road Safety Hero', goal: 'Walk to school through busy traffic, and help a younger child to cross.', today: 'wave a thank-you when a driver stops for you.', icon: 'road', colour: '#b04c0c', mission: 8 },
    { key: 'their-space', name: 'Respect Their Space', goal: 'A famous cricketer’s family is stuck in a crowd. You are in that crowd.', today: 'before you post a photo of a friend, show it to them first.', icon: 'space', colour: '#8e1d3f', mission: 9 },
    { key: 'needs-wants', name: 'Needs vs Wants', goal: 'You have limited money and plenty of choices. Can you separate what you need from what you simply want? Make smart choices, spend wisely and protect your savings.', today: 'before you buy something, sleep on it for one night.', icon: 'basket', colour: '#4c6b12', mission: 10 },
    { key: 'community', name: 'Community Helper', goal: 'Meet the people of one street, and find out who needs your help and how.', today: 'ask “Can I help you?” and wait for the answer.', icon: 'help', colour: '#7a3b8f', mission: 11 },
  ] as CivicGame[],
};
