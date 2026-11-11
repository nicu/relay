// A doc's snapshot by section (`docs_read`): its outline, and the text
// under one heading, found by its text or its anchor. Pure Markdown reading:
// fences are skipped, so a `#` in code is never a heading.

import { headingSlug, inlineText } from '../knowledge/extractors/docs';

export interface DocHeading {
  level: number;
  text: string;
  /** The heading's anchor (`#acceptance-criteria`), as `docs_search` paths name it. */
  slug: string;
}

const ATX = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t#]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

/** Each heading with the line it's on. */
function headingLines(markdown: string) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const found: (DocHeading & { line: number })[] = [];
  const slugs = new Map<string, number>();
  let fence: string | null = null;
  lines.forEach((line, index) => {
    const opens = FENCE.exec(line);
    if (fence) {
      if (line.trim().startsWith(fence)) fence = null;
      return;
    }
    if (opens) {
      fence = opens[1][0].repeat(3);
      return;
    }
    const atx = ATX.exec(line);
    if (!atx) return;
    const text = inlineText(atx[2]);
    const base = headingSlug(text);
    const count = slugs.get(base) ?? 0;
    slugs.set(base, count + 1);
    found.push({
      level: atx[1].length,
      text,
      slug: count ? `${base}-${count}` : base,
      line: index,
    });
  });
  return { lines, found };
}

/** A doc's headings, in order. */
export function docOutline(markdown: string): DocHeading[] {
  return headingLines(markdown).found.map(
    ({ line: _line, ...heading }) => heading,
  );
}

/**
 * The section under the heading `section` names (its text, any case, or
 * its slug, with or without `#`), down to the next heading at its level or
 * above; null when no heading matches.
 */
export function docSection(
  markdown: string,
  section: string,
): { heading: DocHeading; text: string } | null {
  const wanted = section.trim().replace(/^#/, '').toLowerCase();
  if (!wanted) return null;
  const { lines, found } = headingLines(markdown);
  const at = found.findIndex(
    (one) => one.text.toLowerCase() === wanted || one.slug === wanted,
  );
  if (at < 0) return null;
  const start = found[at];
  const end = found.slice(at + 1).find((one) => one.level <= start.level);
  const { line: _line, ...heading } = start;
  return {
    heading,
    text: lines
      .slice(start.line, end ? end.line : lines.length)
      .join('\n')
      .trim(),
  };
}
