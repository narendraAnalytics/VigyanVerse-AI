// Learn & Play text, shared by the book page (components/cell-rescue/CellRescue.tsx) and the server HTML copy
// (app/learn-and-play/page.tsx). Only games that are open. No 'use client' here: a server component must read the real object.
export const GAMES_COPY = {
  heading: 'Learn & Play',
  /** The main mission of the page, in the owner's words (2026-12-24). */
  mission: 'Learning today’s science and preparing for tomorrow’s world.',
  why: 'Your textbook tells you how a leaf makes food. Here you swim inside the leaf cell and make it happen. We made these games so that you can do science, not only read about it.',
  today: { title: 'Today’s science', text: 'Missions 1 to 3 come from your Class 10 NCERT book: how a leaf makes food, how water can give us oxygen, and how food becomes energy.' },
  tomorrow: { title: 'Tomorrow’s world', text: 'Mission 4 teaches you to check if a video is true, now that AI can make videos that look real. Mission 5 shows you why some bacteria live on after a medicine, and how to stop them from spreading.' },
  mistakes: { title: 'Mistakes are welcome.', text: 'A wrong move shows you what happens and why, with the NCERT page. The games are free and never change your marks.' },
  start: 'Choose a mission to begin',
  /** Heading of the hand-written note on a mission (owner 2026-12-25). Its lines (`learn`) name what you learn, never a game's answer. */
  learn: 'You will learn',
  games: {
    1: { name: 'Cell Rescue', subject: 'Biology', intro: 'Shrink down, swim inside a living leaf cell and save it. You learn Life Processes by doing it.', learn: ['how a leaf opens its tiny pores', 'what a plant needs to make glucose', 'what light does inside a leaf cell'] },
    2: { name: 'Oxygen Zero', subject: 'Chemistry', intro: 'A space station is losing its air. Fly out, find water and make oxygen from it. You learn chemical equations by doing it.', learn: ['how electricity can split water', 'how to tell hydrogen and oxygen apart', 'why an equation must be balanced'] },
    3: { name: 'The Race', subject: 'Biology', intro: 'Go inside a leg muscle while the race is on. You learn how food becomes energy by doing it.', learn: ['how blood feeds a muscle', 'what happens to glucose in a cell', 'what ATP does for a muscle'] },
    4: { name: 'The AI Detective', subject: 'Artificial Intelligence', intro: 'A video is frightening a whole town. Fly a small detective drone and find out what is true. You learn how to check what you see online by doing it.', learn: ['how to check a video before you share it', 'how to find a source you can trust', 'how AI can make a video'] },
    5: { name: 'Superbug Survival', subject: 'Biology', intro: 'Fly over a dish of living bacteria and let a medicine loose on them. You learn why some of them live on by doing it.', learn: ['where superbugs come from', 'when a medicine helps, and when not', 'how to stop germs from spreading'] },
    6: { name: 'Lunar Mission', subject: 'Space', intro: 'Leave a space station, float on a rope, then walk and drive on the Moon. Bring power, clean air and water back to the Moon base. Your AI teacher Bindu Ma’am tells you about the Moon and India’s missions. Open to everyone.', learn: ['how series and parallel circuits work', 'how to take carbon dioxide out of the air', 'how a concave mirror melts ice, and how a kidney cleans the blood'] },
  } as Record<number, { name: string; subject: string; intro: string; learn: string[] }>,
};
