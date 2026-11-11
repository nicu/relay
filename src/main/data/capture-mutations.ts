// Capture mutations (docs/plans/capture.md), by registry name: local only
// (nothing reaches Jira), undoable by putting the touched rows back as they
// were. A capture is made here from what the caller had (plain text, HTML,
// an .eml file); its HTML never outlives this call.

import {
  captureItemId,
  captureKeys,
  captureTitle,
  normalizeCaptureText,
  readCapture,
  type Capture,
} from '../../shared/capture';
import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { Issue } from '../../shared/data/models';
import { issueKeyProject, isIssueKey } from '../../shared/issue-key';
import { isDraftIssueKey } from '../../shared/new-issue';
import { parseEml } from '../capture/eml';
import { htmlToText } from '../capture/html';
import type { CaptureRepository } from '../db/captures';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

type CaptureMutationName = Extract<MutationName, `capture${string}`>;

export type CaptureMutations = {
  [M in CaptureMutationName]: MutationImpl<MutationParams<M>>;
};

/** A capture's longest text: a whole thread pasted is kept, a book isn't. */
export const CAPTURE_MAX_CHARS = 200_000;

/** A capture's context from the issue it's linked to. */
export function contextOf(
  key: string | null,
  issue: Issue | undefined,
): Pick<Capture, 'issueKey' | 'epicKey' | 'projectKey'> {
  if (!key) return { issueKey: null, epicKey: null, projectKey: null };
  const epic =
    issue?.epic?.key ??
    (issue?.type.toLowerCase() === 'epic' ? issue.key : null);
  return {
    issueKey: key,
    epicKey: epic ?? null,
    projectKey:
      issue?.projectKey ?? (isDraftIssueKey(key) ? null : issueKeyProject(key)),
  };
}

/**
 * A capture from what was sent: an .eml file's message (its headers as an
 * email's), else the plain text, else the HTML read to text. Null when
 * there are no words.
 */
export function makeCapture(
  params: MutationParams<'captureCreate'>,
  linked: Issue | undefined,
  now: number,
): Capture | null {
  let text = '';
  let fromEml: ReturnType<typeof parseEml> | null = null;
  if (params.eml) {
    fromEml = parseEml(params.eml.slice(0, CAPTURE_MAX_CHARS * 4));
    text = fromEml.text;
  } else if (params.text?.trim()) {
    text = params.text;
  } else if (params.html) {
    text = htmlToText(params.html.slice(0, CAPTURE_MAX_CHARS * 4));
  }
  text = normalizeCaptureText(text).slice(0, CAPTURE_MAX_CHARS);
  if (!text) return null;
  const read = fromEml
    ? {
        source: 'email' as const,
        meta: Object.fromEntries(
          (['from', 'to', 'cc', 'subject', 'date'] as const).flatMap((name) =>
            fromEml[name] ? [[name, fromEml[name]]] : [],
          ),
        ),
      }
    : readCapture(text);
  const key = params.issueKey?.trim().toUpperCase() || null;
  return {
    id: params.id,
    text,
    source: read.source,
    meta: read.meta,
    createdAt: now,
    keys: captureKeys(
      [read.meta.subject ?? '', text].filter(Boolean).join('\n'),
    ),
    ...contextOf(key && isIssueKey(key) ? key : null, linked),
    actions: [],
  };
}

export function createCaptureMutations(deps: {
  captures: CaptureRepository;
  issues: { byKeys(keys: string[]): Map<string, Issue> };
  now?: () => number;
}): CaptureMutations {
  const { captures } = deps;
  const now = deps.now ?? Date.now;
  const issue = (key: string | null | undefined) =>
    key ? deps.issues.byKeys([key]).get(key) : undefined;

  /** Puts these captures back as they are now (gone ones go again). */
  const snapshot = (ids: readonly string[]) => {
    const before = ids.map((id) => [id, captures.get(id)] as const);
    return () => {
      for (const [id, capture] of before) {
        if (capture) captures.put(capture);
        else captures.remove([id]);
      }
    };
  };

  const step = (
    ids: readonly string[],
    label: string,
    done: string,
    apply: () => void,
  ): UndoPlan => ({
    label,
    done,
    capture: () => snapshot(ids),
    apply,
  });

  const created = (params: MutationParams<'captureCreate'>) => {
    if (!params.id || captures.get(params.id)) return null;
    return makeCapture(params, issue(params.issueKey?.toUpperCase()), now());
  };

  const linked = ({ id, key }: MutationParams<'captureLink'>) => {
    const capture = captures.get(id);
    const next = key?.trim().toUpperCase() || null;
    if (!capture || capture.issueKey === next) return null;
    return { capture, context: contextOf(next, issue(next)) };
  };

  const named = (ids: readonly string[]) => {
    if (ids.length !== 1) return `${ids.length} captures`;
    const capture = captures.get(ids[0]);
    return capture ? `“${captureTitle(capture)}”` : 'a capture';
  };

  return {
    captureCreate: {
      run(params) {
        const capture = created(params);
        if (capture) captures.put(capture);
      },
      undoable(params) {
        const capture = created(params);
        if (!capture) return null;
        return step(
          [capture.id],
          'Capture',
          `Captured “${captureTitle(capture)}”`,
          () => captures.put(capture),
        );
      },
    },
    captureLink: {
      run(params) {
        const change = linked(params);
        if (change) captures.setContext(params.id, change.context);
      },
      undoable(params) {
        const change = linked(params);
        if (!change) return null;
        const to = change.context.issueKey;
        return step(
          [params.id],
          to ? `Link Capture to ${to}` : 'Unlink Capture',
          to ? `Linked the capture to ${to}` : 'Unlinked the capture',
          () => captures.setContext(params.id, change.context),
        );
      },
    },
    captureDelete: {
      run({ ids }) {
        captures.remove(ids);
      },
      undoable({ ids }) {
        const there = ids.filter((id) => captures.get(id));
        if (there.length === 0) return null;
        const what = named(there);
        return {
          ...step(there, `Delete ${what}`, `Deleted ${what}`, () =>
            captures.remove(there),
          ),
          // Back in Inbox, open.
          afterUndo: {
            id: 'inbox.reveal',
            params: { ids: there.map(captureItemId) },
          },
        };
      },
    },
  };
}
