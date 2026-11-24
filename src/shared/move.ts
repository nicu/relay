// What a move's screen wants against what it was given: the same answer for
// the dialog, MCP, rules and plugins.

import type { MoveAsks, MoveFieldValue, MoveWorklog } from './data/models';

/** What a move can be given beside its status. */
export interface MoveInput {
  fields?: MoveFieldValue[];
  worklog?: MoveWorklog;
}

const isEmpty = (value: string | string[]) =>
  Array.isArray(value) ? value.length === 0 : value.trim() === '';

/** The names of what the move still wants, by what it was given. */
export function moveMissing(asks: MoveAsks, given: MoveInput = {}): string[] {
  const missing = asks.fields
    .filter((field) => {
      const value = given.fields?.find((one) => one.id === field.id)?.value;
      return field.kind === 'other' || value === undefined || isEmpty(value);
    })
    .map((field) => field.name);
  if (asks.worklog === 'required' && !given.worklog) missing.push('a worklog');
  return missing;
}

/**
 * Answers given by a field's name or id (an MCP client's, a plugin's) as
 * the move's screen names its fields; those it doesn't ask for are left out.
 */
export function namedMoveFields(
  asks: MoveAsks | null,
  named: Record<string, string | string[]> = {},
): MoveFieldValue[] {
  return (asks?.fields ?? []).flatMap((field) => {
    const value = named[field.id] ?? named[field.name];
    return value === undefined
      ? []
      : [{ id: field.id, kind: field.kind, value }];
  });
}
