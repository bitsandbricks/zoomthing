const MARKER = /^(?:[-•*–—]\s+|\d{1,3}[.)]\s+)/;

/**
 * Parse pasted text as a list (plan §7): at least two marker lines
 * (`-`, `•`, `*`, `1.` …). Markers are stripped; unmarked lines continue
 * the previous item. Returns null when the text is not a list.
 */
export function parsePastedList(text: string): string[] | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const nonEmpty = lines.filter((l) => l.trim() !== '');
  const marked = nonEmpty.filter((l) => MARKER.test(l.trim()));
  if (marked.length < 2) return null;

  const items: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (MARKER.test(line)) {
      items.push(line.replace(MARKER, '').trim());
    } else if (items.length) {
      items[items.length - 1] += ` ${line}`;
    } else {
      items.push(line);
    }
  }
  const clean = items.map((i) => i.trim()).filter(Boolean);
  return clean.length >= 2 ? clean : null;
}
