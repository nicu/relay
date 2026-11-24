// Playbooks' files (docs/plans/playbooks.md › Import and export), as rules'
// and skills' are: the file the export writes, reading one back from
// untrusted input, and what an import would change. Pure.

import type {
  Playbook,
  PlaybookAction,
  PlaybookCondition,
  PlaybookStep,
} from './playbooks';

export interface PlaybooksFile {
  app: 'relay';
  kind: 'playbooks';
  version: 1;
  exportedAt: string;
  playbooks: Playbook[];
}

export interface PlaybooksImportEntry {
  playbook: Playbook;
  /**
   * `unchanged`: the same content is already here (shown, not tickable);
   * `replaces`: same id, other content; `new`.
   */
  state: 'new' | 'replaces' | 'unchanged';
}

export interface PlaybooksImportPreview {
  fileName: string;
  entries: PlaybooksImportEntry[];
}

/** Longest name or description kept. */
const NAME_MAX = 120;
const DESCRIPTION_MAX = 2_000;
/** Longest comment a step posts. */
const TEXT_MAX = 20_000;
/** Most playbooks one file may hold, and steps one playbook. */
const FILE_MAX = 200;
const STEPS_MAX = 50;
const ID = /^[\w-]{1,100}$/;

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown, max = NAME_MAX) =>
  typeof value === 'string' ? value.slice(0, max) : '';

function action(value: unknown): PlaybookAction | null {
  if (!isObject(value)) return null;
  switch (value.kind) {
    case 'move': {
      const status = str(value.status).trim();
      if (!status) return null;
      const byProject = isObject(value.byProject)
        ? Object.fromEntries(
            Object.entries(value.byProject).filter(
              (pair): pair is [string, string] =>
                typeof pair[1] === 'string' && !!pair[1].trim(),
            ),
          )
        : {};
      return {
        kind: 'move',
        status,
        ...(Object.keys(byProject).length > 0 ? { byProject } : {}),
      };
    }
    case 'assignToMe':
    case 'startTimer':
    case 'stopTimer':
      return { kind: value.kind };
    case 'comment': {
      const text = str(value.text, TEXT_MAX);
      return text.trim() ? { kind: 'comment', text } : null;
    }
    case 'askAssistant': {
      const skillId = str(value.skillId).trim();
      return ID.test(skillId)
        ? {
            kind: 'askAssistant',
            skillId,
            skillName: str(value.skillName).trim() || skillId,
          }
        : null;
    }
    case 'openIn': {
      const target = str(value.target).trim();
      return target
        ? {
            kind: 'openIn',
            target,
            targetName: str(value.targetName).trim() || target,
          }
        : null;
    }
    case 'playbook': {
      const id = str(value.id).trim();
      return ID.test(id) ? { kind: 'playbook', id } : null;
    }
    default:
      return null;
  }
}

const CONDITIONS: readonly PlaybookCondition['kind'][] = [
  'unassigned',
  'assignedToMe',
  'timerRunning',
  'timerStopped',
];

function step(value: unknown, index: number): PlaybookStep | null {
  if (!isObject(value)) return null;
  const done = action(value.action);
  if (!done) return null;
  const id = str(value.id).trim();
  const when =
    isObject(value.when) &&
    (CONDITIONS as readonly unknown[]).includes(value.when.kind)
      ? ({ kind: value.when.kind } as PlaybookCondition)
      : undefined;
  return {
    id: ID.test(id) ? id : `s-${index + 1}`,
    action: done,
    ...(when ? { when } : {}),
    ...(value.optional === true ? { optional: true } : {}),
    ...(value.optional === true && value.on === true ? { on: true } : {}),
  };
}

/**
 * A playbook from untrusted input; null when its id is missing or
 * malformed. Steps the app can't run are dropped, long text cut.
 */
export function normalizePlaybook(value: unknown): Playbook | null {
  if (!isObject(value)) return null;
  const id = str(value.id).trim();
  if (!ID.test(id)) return null;
  const description = str(value.description, DESCRIPTION_MAX).trim();
  const steps = Array.isArray(value.steps)
    ? value.steps
        .slice(0, STEPS_MAX)
        .map(step)
        .filter((one): one is PlaybookStep => !!one)
    : [];
  return {
    id,
    name: str(value.name).trim() || 'Untitled playbook',
    ...(description ? { description } : {}),
    steps,
  };
}

/** A playbooks file's name: the playbook's, or the list's. */
export const exportFileName = (chosen: readonly Playbook[]) =>
  chosen.length === 1
    ? `${chosen[0].name.replace(/[^\w -]+/g, '').trim() || 'playbook'}.json`
    : 'relay-playbooks.json';

export function toPlaybooksFile(
  playbooks: Playbook[],
  now = new Date(),
): PlaybooksFile {
  return {
    app: 'relay',
    kind: 'playbooks',
    version: 1,
    exportedAt: now.toISOString(),
    playbooks,
  };
}

/** The playbooks in an imported file; throws with a readable reason when it isn't one. */
export function parsePlaybooksFile(text: string): Playbook[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const listed = isObject(parsed) ? parsed.playbooks : null;
  const playbooks = Array.isArray(parsed)
    ? parsed
    : Array.isArray(listed)
      ? listed
      : null;
  if (!playbooks) throw new Error('The file has no playbooks in it.');
  if (playbooks.length > FILE_MAX)
    throw new Error(`The file has more than ${FILE_MAX} playbooks.`);
  const seen = new Set<string>();
  return playbooks.map(normalizePlaybook).filter((one): one is Playbook => {
    if (!one || seen.has(one.id)) return false;
    seen.add(one.id);
    return true;
  });
}

/** What a playbook does, ids of its steps aside: the same content is the same playbook. */
export function playbookContent(playbook: Playbook): string {
  return JSON.stringify({
    name: playbook.name,
    description: playbook.description ?? '',
    steps: playbook.steps.map(({ id: _id, ...rest }) => rest),
  });
}

/** Each incoming playbook against the current list. */
export function playbookImportEntries(
  incoming: readonly Playbook[],
  current: readonly Playbook[],
): PlaybooksImportEntry[] {
  const ids = new Set(current.map((one) => one.id));
  const contents = new Set(current.map(playbookContent));
  return incoming.map((playbook) => ({
    playbook,
    state: contents.has(playbookContent(playbook))
      ? 'unchanged'
      : ids.has(playbook.id)
        ? 'replaces'
        : 'new',
  }));
}

/**
 * The list after importing the chosen ones (`ids`; none: all): each replaces
 * the playbook with its id, else goes at the end. Null when nothing changes.
 */
export function importedPlaybooks(
  current: readonly Playbook[],
  incoming: readonly Playbook[],
  ids?: readonly string[],
): Playbook[] | null {
  const chosen = incoming
    .map(normalizePlaybook)
    .filter((one): one is Playbook => !!one && (!ids || ids.includes(one.id)));
  if (chosen.length === 0) return null;
  const next = [...current];
  for (const playbook of chosen) {
    const index = next.findIndex((one) => one.id === playbook.id);
    if (index >= 0) next[index] = playbook;
    else next.push(playbook);
  }
  return next;
}
