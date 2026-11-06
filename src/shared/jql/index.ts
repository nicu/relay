// JQL, read the same way everywhere (docs/data-layer.md › JQL): the parser,
// its tree, the field model and its dates. Compiled to SQL in main
// (db/jql-plan.ts).

export * from './ast';
export * from './fields';
export { parseJql, jqlText } from './parse';
export { jqlDay, jqlMoment, isMidnight, JQL_DATE_FUNCTIONS } from './time';
export type { JqlClock } from './time';

/** A clause the local copy can't answer, and why: Jira answers it. */
export interface JqlUnsupported {
  /** The clause as written (`status WAS Done`). */
  clause: string;
  reason: string;
  start: number;
  end: number;
}
