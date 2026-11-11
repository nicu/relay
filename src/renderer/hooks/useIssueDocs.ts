import { useMemo, useState } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import {
  issueDocsOf,
  type DocScope,
  type IssueDocs,
} from '../../shared/docs/model';
import { issueTypeKind } from '../../shared/workflow';
import { useDocSources } from '../data/useDocs';
import { useIssueDetails } from '../data/useIssueDetails';
import type { MenuPoint } from '../primitives';
import { docRows, type DocRow } from '../view-models/docs';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu } from './useContextMenu';

const NO_SOURCES = { projectDocs: [], snapshots: [] };

/** A command whose refusal (a doc attached in Jira, an address that isn't one) shows as a toast. */
const run = (promise: Promise<unknown>) =>
  void promise.catch((error: unknown) =>
    runCommand('app.toast', {
      message: error instanceof Error ? error.message : String(error),
    }),
  );

const isWeb = (url: string) => /^https?:/.test(url);

/** Where the add field puts a doc: this issue (or epic), or its project. */
export type DocTarget = 'own' | 'project';

/**
 * An issue's Docs (docs/plans/doc-sources.md): what it sees, resolved
 * from its details, its epic's and its project's docs (`issueDocsOf`), as
 * rail rows; adding (`docs.addToIssue`, `docs.addToProject`, the field),
 * a found link made a doc with one click, a doc's menu, and Refresh. Every
 * change is a `docs.*` command.
 */
export function useIssueDocs(issueKey: string, data: IssueDetails) {
  const { issue } = data;
  const epicKey = issue.epic?.key;
  // Without an epic this reads the issue's own details again (cached).
  const epic = useIssueDetails(epicKey ?? issueKey);
  const sources = useDocSources(issue.projectKey);
  const openMenu = useContextMenu();
  const [adding, setAdding] = useState<{
    target: DocTarget;
    text: string;
  } | null>(null);

  const own: DocScope = {
    kind: issueTypeKind(issue.type) === 'epic' ? 'epic' : 'issue',
    key: issueKey,
  };
  const project: DocScope = { kind: 'project', key: issue.projectKey };

  const docs: IssueDocs = useMemo(
    () =>
      issueDocsOf(
        data,
        epicKey ? (epic.data ?? null) : null,
        sources.data ?? NO_SOURCES,
      ),
    [data, epicKey, epic.data, sources.data],
  );
  const add = (url: string, scope: DocScope) =>
    run(runCommand('docs.add', { url, scope }));
  const rows = useMemo(
    () => docRows(docs, (url) => add(url, own)),
    // `add` only runs a command; the docs decide the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docs],
  );

  useCommandHandler('docs.addToIssue', () =>
    setAdding({ target: 'own', text: '' }),
  );
  useCommandHandler('docs.addToProject', () =>
    setAdding({ target: 'project', text: '' }),
  );

  const urlOf = (row: DocRow) =>
    row.kind === 'doc' ? row.doc.url : row.kind === 'found' ? row.url : null;

  return {
    docs,
    rows,
    /** What's typed in the add field and where it goes, while it's open. */
    adding,
    startAdding: (target: DocTarget) => setAdding({ target, text: '' }),
    setText: (text: string) =>
      setAdding((now) => (now ? { ...now, text } : now)),
    stopAdding: () => setAdding(null),
    submit: () => {
      const url = adding?.text.trim();
      if (url && adding) add(url, adding.target === 'own' ? own : project);
      setAdding(null);
    },
    refreshAll: () => run(runCommand('docs.refresh', { key: issueKey })),
    open: (row: DocRow) => {
      const url = urlOf(row);
      if (url && isWeb(url)) void runCommand('app.openExternal', { url });
    },
    menu: (row: DocRow, at?: MenuPoint) => {
      if (row.kind === 'group') return;
      const url = row.kind === 'doc' ? row.doc.url : row.url;
      const toProject = {
        label: 'Add to project docs',
        run: () => add(url, project),
      };
      const actions =
        row.kind === 'found'
          ? [{ label: 'Add as doc', run: () => add(url, own) }, toProject]
          : [
              {
                label: 'Refresh',
                run: () => run(runCommand('docs.refresh', { url })),
              },
              ...(row.doc.scope.kind === 'project' ? [] : [toProject]),
            ];
      const removable =
        row.kind === 'doc' &&
        (row.doc.origin === 'local' || row.doc.origin === 'project');
      void openMenu(
        [
          ...(isWeb(url)
            ? [
                {
                  label: 'Open in browser',
                  run: () => void runCommand('app.openExternal', { url }),
                },
              ]
            : []),
          {
            label: 'Copy link',
            run: () => void runCommand('app.copyText', { text: url }),
          },
          { separator: true } as const,
          ...actions,
          ...(removable
            ? [
                { separator: true } as const,
                {
                  label: 'Remove',
                  run: () =>
                    run(
                      runCommand('docs.remove', { url, scope: row.doc.scope }),
                    ),
                },
              ]
            : []),
        ],
        at,
      );
    },
  };
}
