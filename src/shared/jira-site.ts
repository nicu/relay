// What the app keeps of the Jira site beside its issues (settings, the
// issue details' moves): priorities, versions, custom fields, issue types,
// a status's moves and Jira's rate-limit pause. Read by db/, data/ and the
// renderer; jira/ maps Jira's answers into them.

import type { IssueStatus } from './data/models';

/** A priority as the app keeps it. */
export interface PriorityRef {
  id: string;
  name: string;
}

/** A project version (a fix version). */
export interface VersionRef {
  versionId: string;
  name: string;
  /** `YYYY-MM-DD`, when Jira has one (release readiness, the handover). */
  releaseDate?: string;
}

export interface SiteField {
  id: string;
  name: string;
  /**
   * Its type (`schema.custom`, e.g. `…:textarea` for a Paragraph field);
   * absent in lists kept before it was read.
   */
  custom?: string;
}

/** An issue type the form offers. */
export interface IssueTypeRef {
  id: string;
  name: string;
  subtask: boolean;
}

/** A move the workflow offers from a status: its transition, and where it leads. */
export interface TransitionMove {
  transitionId: string;
  to: IssueStatus;
}

/** The moves an issue had from a status, as read (`from`: that status's id). */
export interface TransitionSet {
  from: string;
  moves: TransitionMove[];
}

/** A pause as it's kept over a restart (setting `jira.pause`). */
export interface KeptPause {
  until: number;
  repeats: number;
  /** When it was kept. */
  at: number;
}
