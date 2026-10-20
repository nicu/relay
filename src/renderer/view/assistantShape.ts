import { ASSISTANT_JOBS, type AssistantRun } from '../../shared/assistant';
import { formatAge, formatElapsed, plural } from '../../shared/format';

/** Steps a running draft lists: the newest few, the last one live. */
const STEPS_SHOWN = 4;

export interface DraftBasisView {
  /** "6 files · PAY-776" */
  summary: string;
  rows: { label: string; value: string; mono?: boolean }[];
  files: string[];
}

export type AssistantDraftView =
  | {
      state: 'running';
      job: string;
      /** Earlier steps, oldest first; then the one it's on. */
      earlier: string[];
      current: string;
      elapsed: string;
    }
  | {
      state: 'done';
      job: string;
      age: string;
      text: string;
      basis?: DraftBasisView;
    }
  | {
      state: 'failed';
      job: string;
      age: string;
      error: string;
      /** The fix is in Settings › Model: a model, or a linked repository. */
      fix?: 'model' | 'repo';
    };

/** A run as the suggestion card draws it. */
export function assistantDraftView(
  run: AssistantRun,
  now: number,
): AssistantDraftView | null {
  const job = ASSISTANT_JOBS[run.job];
  const ended = run.endedAt ?? run.startedAt + (run.basis?.ms ?? 0);
  switch (run.state) {
    case 'running': {
      const steps = run.steps.slice(-STEPS_SHOWN);
      return {
        state: 'running',
        job,
        earlier: steps.slice(0, -1),
        current: steps.at(-1) ?? 'Starting…',
        elapsed: formatElapsed(now - run.startedAt),
      };
    }
    case 'done':
      return {
        state: 'done',
        job,
        age: formatAge(ended, now),
        text: run.text ?? '',
        basis: run.basis && {
          summary: [plural(run.basis.files.length, 'file'), run.basis.branch]
            .filter(Boolean)
            .join(' · '),
          rows: [
            ...(run.basis.branch
              ? [{ label: 'Branch', value: run.basis.branch, mono: true }]
              : []),
            { label: 'Model', value: run.basis.model, mono: true },
            { label: 'Took', value: formatElapsed(run.basis.ms) },
          ],
          files: run.basis.files,
        },
      };
    case 'failed':
      return {
        state: 'failed',
        job,
        age: formatAge(ended, now),
        error: run.error ?? 'The Assistant stopped.',
        fix:
          run.reason === 'no-repo'
            ? 'repo'
            : run.reason === 'no-model'
              ? 'model'
              : undefined,
      };
    default:
      return null;
  }
}
