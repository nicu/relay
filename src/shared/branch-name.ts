// A new branch's name for an issue (docs/plans/git-status.md › Copy Branch
// Name): `PAY-123-fix-refund-rounding`, by the user's pattern. Pure.

import { issueTypeKind } from './workflow';

/** Lower case, ASCII, dashes, at most `max` characters, cut on a dash. */
export function slug(text: string, max = 40): string {
  const plain = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const dash = cut.lastIndexOf('-');
  return (dash > max / 2 ? cut.slice(0, dash) : cut).replace(/-+$/, '');
}

/** An issue's branch name by `pattern` (`{key}`, `{title}`, `{type}`). */
export function branchName(
  pattern: string,
  issue: { key: string; summary: string; type?: string },
): string {
  const type = issueTypeKind(issue.type);
  const name = pattern
    .replaceAll('{key}', issue.key)
    .replaceAll('{title}', slug(issue.summary))
    .replaceAll('{type}', type === 'bug' ? 'bug' : 'feature');
  return name.replace(/-+$/, '').replace(/\/-/, '/');
}
