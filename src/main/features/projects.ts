// The projects the user follows (docs/plans/projects.md): the `projects.followed`
// store, kept in settings. Until the user chooses, they're the projects of
// the user's own issues, found once connected; none found leaves them
// unchosen, for the Projects setup step to ask.

import { net } from 'electron';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import { isOfflineError } from '../jira/issues';
import { fetchInvolvedProjectKeys } from '../jira/projects';
import type { JiraService } from './jira-connection';

export interface ProjectsService {
  /** Whether the user's followed projects are set (found or chosen). */
  chosen(): boolean;
  /**
   * Finds the projects of the user's issues while none are set, and follows
   * them when there are some. False when it couldn't tell (offline).
   */
  find(): Promise<boolean>;
}

export function registerProjects(
  context: AppContext,
  jira: JiraService,
  record: RecordUndo,
): ProjectsService {
  const { commands, stores, settings } = context;
  stores.define('projects.followed', settings.get('projects.followed') ?? []);

  const follow = (keys: string[]) => {
    const sorted = [...new Set(keys)].sort();
    settings.set('projects.followed', sorted);
    stores.set('projects.followed', sorted);
  };

  commands.handle('projects.setFollowed', ({ keys }) => follow(keys));

  // One project, from its sidebar row: from a window, an undo step.
  const change = (
    window: unknown,
    next: string[],
    words: { label: string; done: string },
  ) => {
    if (!window) {
      follow(next);
      return;
    }
    record(
      {
        ...words,
        capture: () => {
          const was = stores.get('projects.followed');
          return () => follow(was);
        },
        apply: () => follow(next),
      },
      [],
    );
  };
  commands.handle('projects.follow', ({ key }, { window }) => {
    const now = stores.get('projects.followed');
    if (now.includes(key)) return;
    change(window, [...now, key], {
      label: `Follow ${key}`,
      done: `Following ${key}`,
    });
  });
  commands.handle('projects.unfollow', ({ key }, { window }) => {
    const now = stores.get('projects.followed');
    if (!now.includes(key)) return;
    change(
      window,
      now.filter((k) => k !== key),
      { label: `Unfollow ${key}`, done: `Stopped following ${key}` },
    );
  });

  let finding: Promise<boolean> | undefined;
  const find = () => {
    if (settings.get('projects.followed')) return Promise.resolve(true);
    const client = jira.client();
    if (!client || !net.isOnline()) return Promise.resolve(false);
    finding ??= fetchInvolvedProjectKeys(client)
      .then((keys) => {
        if (keys.length > 0 && !settings.get('projects.followed')) follow(keys);
        return true;
      })
      .catch((error: unknown) => {
        if (!isOfflineError(error))
          console.warn('[jira] projects of your issues not read', error);
        return false;
      })
      .finally(() => {
        finding = undefined;
      });
    return finding;
  };

  // Connected: found, unless chosen. Disconnected: another site has its own.
  let connected = stores.get('jira.connection').status === 'connected';
  if (connected) void find();
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    const status = (value as { status: string }).status;
    if (status === 'start') stores.set('projects.followed', []);
    const now = status === 'connected';
    if (now && !connected) void find();
    connected = now;
  });

  return {
    chosen: () => settings.get('projects.followed') !== undefined,
    find,
  };
}
