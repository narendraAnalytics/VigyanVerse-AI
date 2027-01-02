// The NCERT badge is written by code from the textbook passages the server found, never by the model (owner rule).
export type Citation = { chapterNumber: number | null; section: string | null; pageStart: number; pageEnd: number };

export function ncertBadges(citations: Citation[] | null | undefined): string[] {
  const badges = (citations ?? []).map((c) => {
    const pages = c.pageEnd > c.pageStart ? `${c.pageStart}-${c.pageEnd}` : `${c.pageStart}`;
    return `NCERT${c.chapterNumber ? ` Ch ${c.chapterNumber}` : ''} · p. ${pages}`;
  });
  return [...new Set(badges)];
}
