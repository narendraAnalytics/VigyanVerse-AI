/** The five bottom tabs, left to right. `name` is the file in app/(tabs). */
export const TABS = [
  { name: 'index', label: 'Home', color: '#1f5f5b' },
  { name: 'learn', label: 'Learn', color: '#3d7a45' },
  { name: 'ask', label: 'Ask', color: '#1f5f5b' },
  { name: 'exams', label: 'Exams', color: '#8a2f3b' },
  { name: 'me', label: 'Me', color: '#6b4019' },
] as const;

export const BAR_HEIGHT = 68;
/** How far the Ask button stands above the bar. */
export const BAR_RAISE = 26;
