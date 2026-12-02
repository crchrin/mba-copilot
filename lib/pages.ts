/**
 * How Sources Used names a passage's pages: "p. 4", "pp. 4–5", or null when the passage has
 * none (files other than PDFs, and PDFs uploaded before page numbers were kept).
 */
export function pageLabel(pageStart?: number | null, pageEnd?: number | null): string | null {
  if (!Number.isInteger(pageStart) || !Number.isInteger(pageEnd)) return null;
  const start = pageStart as number;
  const end = pageEnd as number;
  if (start < 1 || end < start) return null;
  return start === end ? `p. ${start}` : `pp. ${start}–${end}`;
}
