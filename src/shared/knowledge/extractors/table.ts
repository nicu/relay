// A table row as a passage's text, the same for Jira's and Markdown's
// tables: `Tier: Gold · Cost: $500`.

/** A row's text: each cell after its header (`Header: cell`), joined with ` · `. */
export function tableRow(
  header: readonly string[] | null,
  values: readonly string[],
): string {
  return values
    .map((cell, at) => (header?.[at] && cell ? `${header[at]}: ${cell}` : cell))
    .filter(Boolean)
    .join(' · ');
}
