// A release's notes (release readiness): local only, like an epic's
// decisions (decision-mutations.ts), undone by putting the line back as it
// was. Nothing reaches Jira.

import type { MutationParams } from '../../shared/data/mutations';
import type { ReleaseNotesRepository } from '../db/release-notes';
import type { MutationImpl } from './mutations';

export type ReleaseMutations = {
  releaseNoteEdit: MutationImpl<MutationParams<'releaseNoteEdit'>>;
};

/** A line's words as kept: one line, trimmed; empty puts the summary back. */
const kept = (text: string | null) => {
  const line = text?.replace(/\s+/g, ' ').trim();
  return line ? line : null;
};

export function createReleaseMutations(deps: {
  notes: ReleaseNotesRepository;
  now?: () => number;
}): ReleaseMutations {
  const { notes } = deps;
  const now = deps.now ?? Date.now;
  const write = (
    { project, release, key }: MutationParams<'releaseNoteEdit'>,
    text: string | null,
  ) => notes.put(project, release, key, text, now());
  return {
    releaseNoteEdit: {
      run: (params) => write(params, kept(params.text)),
      undoable: (params) => {
        const before =
          notes.edits(params.project, params.release)[params.key] ?? null;
        const after = kept(params.text);
        if (before === after) return null;
        return {
          label: `Edit ${params.key}'s line in ${params.release}'s notes`,
          done: `Edited ${params.key}'s line in ${params.release}'s notes`,
          capture: () => () => write(params, before),
          apply: () => write(params, after),
        };
      },
    },
  };
}
