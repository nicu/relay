// Release readiness's actions (shared/release-readiness.ts), each with
// explicit targets so a window, ⌘K, MCP or a plugin runs them alike:
// `release.moveToNext` and `release.addIssues` edit fix versions through
// `issue.editListMany` (the outbox, one undo step from a window);
// `release.reopen` moves a done issue back to work through `issue.move`;
// `release.copyNotes` copies the notes draft; `release.editNote` keeps a
// line's own words (local only, never Jira).

import type { MoveOutcome } from '../../shared/data/models';
import {
  releaseNotesText,
  reopenTarget,
  sameRelease,
} from '../../shared/release-readiness';
import type { BrowserWindow } from 'electron';
import type { AppContext } from '../core/context';
import type { Write } from '../data/mutations';
import { runQuery, type Queries } from '../data/queries';

export function registerReleases(
  { commands }: AppContext,
  { write, queries }: { write: Write; queries: Queries },
) {
  /** The release's name as the issue's project has it (`4.2`, not `4.2.0`). */
  const versionNames = async (key: string, window: BrowserWindow | null) => {
    const { versions } = (await commands.run(
      'issues.versionChoices',
      { key },
      window,
    )) ?? { versions: [] };
    return versions.map((version) => version.name);
  };

  commands.handle(
    'release.moveToNext',
    async ({ keys, project, release }, origin) => {
      if (keys.length === 0) return { to: null, outcome: null };
      const { readiness } = runQuery(queries, 'releaseReadiness', {
        project,
        release,
      }).data;
      if (!readiness.next) return { to: null, outcome: null };
      const names = await versionNames(keys[0], origin.window);
      const to =
        names.find((name) => sameRelease(name, readiness.next!)) ??
        readiness.next;
      const remove = [
        ...new Set([
          release,
          ...names.filter((name) => sameRelease(name, release)),
        ]),
      ];
      const outcome = await commands.run(
        'issue.editListMany',
        { keys, field: 'fixVersions', add: [to], remove },
        origin.window,
      );
      return { to, outcome: outcome ?? null };
    },
  );

  commands.handle('release.addIssues', async ({ keys, release }, origin) => {
    const names =
      keys.length > 0 ? await versionNames(keys[0], origin.window) : [];
    const name = names.find((one) => sameRelease(one, release)) ?? release;
    const outcome = await commands.run(
      'issue.editListMany',
      { keys, field: 'fixVersions', add: [name] },
      origin.window,
    );
    return outcome ?? { changed: [], unchanged: [], refused: [] };
  });

  commands.handle('release.reopen', async ({ key }, origin) => {
    const issue = runQuery(queries, 'issueFields', { key }).data?.issue;
    if (!issue)
      return { to: null, outcome: null, reason: `${key} isn't stored.` };
    if (issue.status.category !== 'done')
      return { to: null, outcome: null, reason: `${key} isn't done.` };
    const { state, moves } = (await commands.run(
      'issues.transitions',
      { key },
      origin.window,
    )) ?? { state: 'failed', moves: [] };
    if (state !== 'ready') {
      return {
        to: null,
        outcome: null,
        reason:
          state === 'waiting'
            ? `${key}'s last move isn't in Jira yet.`
            : `${key}'s moves aren't known: Jira can't be asked now.`,
      };
    }
    const to = reopenTarget(moves, issue.status);
    if (!to) {
      return {
        to: null,
        outcome: null,
        reason: `${key}'s workflow has no way back from ${issue.status.name}.`,
      };
    }
    const outcome: MoveOutcome | undefined = await commands.run(
      'issue.move',
      { key, statusId: to.id },
      origin.window,
    );
    return { to, outcome: outcome ?? null };
  });

  commands.handle('release.copyNotes', async ({ project, release }) => {
    const { notes } = runQuery(queries, 'releaseReadiness', {
      project,
      release,
    }).data;
    const text = releaseNotesText(release, notes);
    await commands.run('app.copyText', { text });
    await commands.run('app.toast', {
      message: `Copied the notes for ${release}`,
    });
    return { text };
  });

  commands.handle('release.editNote', (params, origin) => {
    write('releaseNoteEdit', params, { record: !!origin.window });
  });
}
