// Release readiness's actions (shared/release-readiness.ts), each with
// explicit targets so a window, ⌘K, MCP or a plugin runs them alike:
// `releases.moveToNext` and `releases.add` edit fix versions through
// `issues.editListMany` (the outbox, one undo step from a window);
// `releases.reopen` moves a done issue back to work through `issues.move`;
// `releases.copyNotes` copies the notes draft; `releases.setNote` keeps a
// line's own words (local only, never Jira).

import type { BatchOutcome } from '../../shared/batch';
import type { MoveOutcome } from '../../shared/data/models';
import { issueKeyProject } from '../../shared/issue-key';
import {
  releaseKey,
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

  // Each issue to its own project's next release (a release across
  // projects: `project` left out). Projects whose next is the same release
  // move in one `issues.editListMany`, one undo step; versions match however
  // each project spells them.
  commands.handle(
    'releases.moveToNext',
    async ({ keys, project, release }, origin) => {
      if (keys.length === 0) return { to: null, outcome: null };
      const byProject = new Map<string, string[]>();
      for (const key of keys) {
        const own = project ?? issueKeyProject(key);
        byProject.set(own, [...(byProject.get(own) ?? []), key]);
      }
      const byNext = new Map<string, { to: string; keys: string[] }>();
      const refused: BatchOutcome['refused'] = [];
      for (const [own, ownKeys] of byProject) {
        const { next } = runQuery(queries, 'releaseReadiness', {
          project: own,
          release,
        }).data.readiness;
        if (!next) {
          for (const key of ownKeys)
            refused.push({
              key,
              error: `${own} has no release after ${release}.`,
            });
          continue;
        }
        const group = byNext.get(releaseKey(next)) ?? { to: next, keys: [] };
        group.keys.push(...ownKeys);
        byNext.set(releaseKey(next), group);
      }
      if (byNext.size === 0) return { to: null, outcome: null };
      const outcomes: BatchOutcome[] = [];
      let first: string | null = null;
      for (const group of byNext.values()) {
        const names = await versionNames(group.keys[0], origin.window);
        const to =
          names.find((name) => sameRelease(name, group.to)) ?? group.to;
        first ??= to;
        const remove = [
          ...new Set([
            release,
            ...names.filter((name) => sameRelease(name, release)),
          ]),
        ];
        const outcome = await commands.run(
          'issues.editListMany',
          { keys: group.keys, field: 'fixVersions', add: [to], remove },
          origin.window,
        );
        if (outcome) outcomes.push(outcome);
      }
      return {
        to: first,
        outcome: {
          changed: outcomes.flatMap((o) => o.changed),
          unchanged: outcomes.flatMap((o) => o.unchanged),
          refused: [...outcomes.flatMap((o) => o.refused), ...refused],
        },
      };
    },
  );

  commands.handle('releases.add', async ({ keys, release }, origin) => {
    const names =
      keys.length > 0 ? await versionNames(keys[0], origin.window) : [];
    const name = names.find((one) => sameRelease(one, release)) ?? release;
    const outcome = await commands.run(
      'issues.editListMany',
      { keys, field: 'fixVersions', add: [name] },
      origin.window,
    );
    return outcome ?? { changed: [], unchanged: [], refused: [] };
  });

  commands.handle('releases.reopen', async ({ key }, origin) => {
    const issue = runQuery(queries, 'issueFields', { key }).data?.issue;
    if (!issue)
      return { to: null, outcome: null, reason: `${key} isn’t stored.` };
    if (issue.status.category !== 'done')
      return { to: null, outcome: null, reason: `${key} isn’t done.` };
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
            ? `${key}'s last move isn’t in Jira yet.`
            : `${key}'s moves aren’t known: Jira can’t be asked now.`,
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
      'issues.move',
      { key, statusId: to.id },
      origin.window,
    );
    return { to, outcome: outcome ?? null };
  });

  commands.handle(
    'releases.copyNotes',
    async ({ project, release }, origin) => {
      const { notes } = project
        ? runQuery(queries, 'releaseReadiness', { project, release }).data
        : runQuery(queries, 'releasePage', { release }).data;
      const text = releaseNotesText(release, notes);
      await commands.run('app.copyText', { text }, origin.window);
      await commands.run(
        'app.toast',
        {
          message: `Copied the notes for ${release}.`,
        },
        origin.window,
      );
      return { text };
    },
  );

  commands.handle('releases.setNote', (params, origin) => {
    write('releaseNoteEdit', params, { record: !!origin.window });
  });
}
