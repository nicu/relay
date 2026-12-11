// The app itself (docs/commands.md): its windows, setup, links and the
// clipboard, the theme, undo and the toast, updates (features/updates.ts,
// docs/updates.md), linked repositories, and the demo's seed.

import { z } from 'zod';
import { command, noInput, oneOf, typed } from '../../operations';
import { SETUP_STEPS } from '../../setup';
import type { ThemePreference } from '../../window-frame';
import type { Toast } from '../../undo';
import type { Notice } from '../../notices';
import type { Action } from '../../rules/model';
import type { MutationName } from '../../data/mutations';
import type { IssueListView } from '../../data/topics';

const THEMES: Record<ThemePreference, true> = {
  system: true,
  light: true,
  dark: true,
  custom: true,
};

const step = z.enum(SETUP_STEPS);
/** `app: true` always means the app action (the toast, ⌘K). */
const undoParams = z.object({ app: z.boolean().optional() }).optional();

export const APP_COMMANDS = {
  // App
  'app.openMainWindow': command({
    host: 'main',
    title: 'Open Relay',
    input: noInput,
  }),
  'app.openSetupWindow': command({
    host: 'main',
    title: 'Connect to Jira…',
    input: noInput,
  }),
  /**
   * Connected: the setup window stays on the steps that are needed, then
   * opens the app (docs/plans/setup.md).
   */
  'setup.afterConnect': command({
    host: 'main',
    title: 'Finish connecting',
    input: noInput,
  }),
  /** Every setup step that applies, in the setup window. */
  'setup.run': command({
    host: 'main',
    title: 'Run setup…',
    palette: {
      section: 'app',
      keywords: 'setup wizard onboarding',
    },
    input: noInput,
  }),
  /**
   * How you'll use Relay: the roles step alone in the setup window, from
   * Settings › Features and ⌘K (docs/modules.md › Roles).
   */
  'setup.chooseRoles': command({
    host: 'main',
    title: 'Choose features by role…',
    palette: {
      section: 'app',
      keywords:
        'role developer contractor tech lead product owner turn on features',
    },
    input: noInput,
  }),
  /** Leaves a step, not offered again on its own. */
  'setup.skip': command({
    host: 'main',
    title: 'Skip',
    input: z.object({ step }),
  }),
  /** A step done (its choice made by its own command): the next one shows. */
  'setup.complete': command({
    host: 'main',
    title: 'Continue',
    input: z.object({ step }),
  }),
  /**
   * The emails the user commits with (preference `commitEmails`), matched
   * as well as each repository's `user.email` (docs/plans/activity.md).
   */
  'repos.setCommitEmails': command({
    host: 'main',
    title: 'Set commit emails',
    input: z.object({ emails: z.array(z.string()) }),
  }),
  'app.openExternal': command({
    host: 'main',
    title: 'Open in browser',
    input: z.object({ url: z.string() }),
  }),
  'app.copyText': command({
    host: 'main',
    title: 'Copy',
    input: z.object({ text: z.string() }),
  }),
  'app.setTheme': command({
    host: 'main',
    title: 'Theme',
    palette: {
      section: 'app',
      entries: [
        { title: 'Theme › Match system', params: { theme: 'system' } },
        { title: 'Theme › Light', params: { theme: 'light' } },
        { title: 'Theme › Dark', params: { theme: 'dark' } },
        { title: 'Theme › Custom', params: { theme: 'custom' } },
      ],
    },
    input: z.object({ theme: oneOf(THEMES) }),
  }),
  // The palette's own field has focus: `app: true` skips the text undo. Show
  // the `app.undo` store's labels and disable the rows when it says so.
  /**
   * Reverts the last app action, or the text edit while a text field has
   * focus. `app: true` always means the app action (the toast, ⌘K).
   */
  'app.undo': command({
    // Also undo / redo the text edit while typing (handled in main).
    keys: 'Mod+Z',
    host: 'main',
    title: 'Undo',
    palette: {
      section: 'app',
      entries: [{ title: 'Undo', params: { app: true } }],
    },
    input: undoParams,
  }),
  /**
   * Undoes the steps recorded after `after` as one (a playbook run from a
   * notification), only while `through` is still the newest; else nothing,
   * and a toast says so.
   */
  'app.undoSince': command({
    host: 'main',
    title: 'Undo',
    input: z.object({
      after: z.number(),
      through: z.number(),
      /** What they did together: `Start work on PAY-12`. */
      label: z.string(),
    }),
    output: typed<{ undone: number }>(),
  }),
  /** Re-applies the last undone app action; `app` as for `app.undo`. */
  'app.redo': command({
    keys: 'Mod+Shift+Z',
    host: 'main',
    title: 'Redo',
    palette: {
      section: 'app',
      entries: [{ title: 'Redo', params: { app: true } }],
    },
    input: undoParams,
  }),
  /** Shows a message in the window's toast (a window's write that failed). */
  /** `sticky`: stays until closed, a reason to read (`Toast.sticky`). */
  'app.toast': command({
    host: 'main',
    title: 'Show message',
    input: z.object({
      message: z.string(),
      /** A command and its params, run as the toast's button: the handler's own. */
      action: typed<Toast['action']>().optional(),
      sticky: z.boolean().optional(),
    }),
  }),
  /** Closes the toast shown (a sticky one's ×). */
  'app.dismissToast': command({
    host: 'main',
    title: 'Close message',
    input: noInput,
  }),
  /**
   * Tells the user something (docs/plans/notifications.md): a desktop
   * notification, the window's dialog (a sticky notice) or toast, by whether
   * a window is in front (`planNotice`). A click runs `open` in the main
   * window.
   */
  'notify.post': command({
    host: 'main',
    title: 'Notify',
    input: typed<Notice>(),
  }),
  /** Closes a notice's dialog (`app.notices`) by its key, its Dismiss or Esc. */
  'notify.dismiss': command({
    host: 'main',
    title: 'Dismiss notice',
    input: z.object({ key: z.string() }),
  }),
  /** Opens a new issue in the public releases repository (shared/updates.ts). */
  'app.reportIssue': command({
    host: 'main',
    title: 'Report an issue…',
    palette: { section: 'app', keywords: 'bug feedback github problem' },
    input: noInput,
  }),
  /**
   * Demo mode only (RELAY_DEMO, src/main/demo/seed-command.ts): stores what
   * a test needs that the demo never makes, as a sync or a tool would, and
   * announces it. Unhandled outside the demo.
   */
  'demo.seed': command({
    host: 'main',
    title: 'Seed demo data',
    input: z.object({
      ruleAsks: z
        .array(
          z.object({
            id: z.string(),
            ruleId: z.string(),
            issueKey: z.string(),
            action: typed<Action>(),
          }),
        )
        .optional(),
      mcpRequests: z
        .array(
          z.object({
            id: z.string(),
            clientId: z.string(),
            clientLabel: z.string(),
            tool: z.string(),
            args: z.unknown(),
            call: z.object({
              mutation: typed<MutationName>(),
              params: z.unknown(),
            }),
            summary: z.string(),
          }),
        )
        .optional(),
      lists: z
        .array(
          z.object({ list: typed<IssueListView>(), keys: z.array(z.string()) }),
        )
        .optional(),
    }),
  }),

  // Updates (features/updates.ts, docs/updates.md)
  /** Asks the releases repository for its latest release now. */
  'updates.check': command({
    host: 'main',
    title: 'Check for updates…',
    palette: { section: 'app', keywords: 'upgrade version new release' },
    input: noInput,
  }),
  /**
   * Gets the update found: downloads the zip to Downloads (macOS), lets
   * Squirrel download it (Windows), or opens its release page (Linux).
   */
  'updates.download': command({
    host: 'main',
    title: 'Download update',
    palette: { section: 'app', keywords: 'upgrade version new release' },
    input: noInput,
  }),
  /** The update downloaded: shows the zip in Finder, or restarts into it (Windows). */
  'updates.install': command({
    host: 'main',
    title: 'Install update',
    input: noInput,
  }),
  /** Opens the release page of the version running. */
  'updates.openReleaseNotes': command({
    host: 'main',
    title: 'Release notes',
    palette: { section: 'app', keywords: 'changelog version what’s new' },
    input: noInput,
  }),
  /**
   * A window saw the connection come back (its `online` event; main has no
   * event of its own): refresh what went stale, send waiting changes.
   */
  'app.wentOnline': command({
    host: 'main',
    title: 'Back online',
    input: noInput,
  }),
  /**
   * Search from anywhere (preference `spotlightShortcut`, ⌥Space in any
   * app): the main window in front, its ⌘K open.
   */
  'app.showFinder': command({
    host: 'main',
    title: 'Search from anywhere',
    input: noInput,
  }),
  /** Reads the linked repositories' branches now: new and merged ones offer their playbook. */
  'git.rescan': command({
    host: 'main',
    title: 'Check repositories now',
    palette: { section: 'app', keywords: 'git branches merged refresh' },
    input: noInput,
  }),
};
