// What a move's screen wants against what it was given: the same answer for
// the dialog, MCP, rules and plugins.

import type { MoveAsks, MoveFieldValue, MoveWorklog } from './data/models';

/** What a move can be given beside its status. */
export interface MoveInput {
  fields?: MoveFieldValue[];
  worklog?: MoveWorklog;
  /** Move anyway, though its commits changed no test file (`MoveAsks.noTests`). */
  withoutTests?: boolean;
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
  if (asks.noTests && !given.withoutTests)
    missing.push('withoutTests (its commits changed no test files)');
  return missing;
}
