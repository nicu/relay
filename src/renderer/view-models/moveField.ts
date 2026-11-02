import type { MoveAsks } from '../../shared/data/models';

/** The input a field Jira asks for takes; anything else is text. */
export function moveFieldInput(kind: MoveAsks['fields'][number]['kind']) {
  if (kind === 'paragraph' || kind === 'comment') return 'paragraph';
  if (kind === 'date') return 'date';
  if (kind === 'number') return 'number';
  return 'text';
}
