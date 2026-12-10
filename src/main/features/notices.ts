// Notices (docs/plans/notifications.md): `notify.post`, the one way anything
// tells the user something. `planNotice` decides from the window's state
// whether it's a desktop notification, the window's dialog (a sticky notice,
// waiting in `app.notices`) or toast, or held while the screen is locked,
// and whether the dock bounces or the taskbar flashes; this shows it. A
// click runs the notice's `open` in the main window, a button its own
// command; either closes the dialog or toast it put up.

import { COMMANDS, type CommandCall } from '../../shared/commands';
import {
  noticeAction,
  noticeMessage,
  planNotice,
  type Notice,
  type WindowFocus,
} from '../../shared/notices';
import { TOAST_MS } from '../../shared/undo';
import type { AppContext } from '../core/context';
import type { NotificationRepository } from '../db/notifications';
import { inQuietHours } from '../rules/hold';
import { errorRefs } from '../errors/log';
import { runInMainWindow } from '../windows/open-main';

/**
 * Why the system didn't show a notification, in words: macOS's "not allowed"
 * (`UNErrorDomain` 1) says where to allow it, or, for a development build
 * (`npm start`, Electron signed ad hoc, which macOS never asks about), how to
 * sign it; anything else as it said it.
 */
export function refusal(title: string, error: string, packaged = true) {
  if (/UNErrorDomain error 1\b/.test(error))
    return packaged
      ? `macOS doesn’t allow notifications from Relay, so “${title}” didn’t show. Allow them in System Settings › Notifications.`
      : `macOS doesn’t allow notifications from this development build, so “${title}” didn’t show: it refuses ad-hoc-signed Electron without asking. Sign it with an Apple Development certificate (docs/plans/notifications.md › Development build on macOS).`;
  return `The system didn’t show the notification “${title}”: ${error}`;
}

/** macOS system sound for Settings → Sound "Subtle". */
const SUBTLE_SOUND = 'Tink';

export function registerNotices(
  context: AppContext,
  deps: {
    /** Whether a Relay window is in front, the main one behind others, or none showing. */
    window: () => WindowFocus;
    /** The notifications history (MCP `get_notifications`). */
    history: Pick<NotificationRepository, 'add'>;
    /** The screen locking and unlocking (tests: none). */
    power?: {
      on(event: 'lock-screen' | 'unlock-screen', listener: () => void): void;
    };
    now?: () => number;
    /** A packaged build, not `npm start` (how a refusal says to fix it). */
    packaged?: boolean;
  },
) {
  const { commands, stores, outbound } = context;
  const now = deps.now ?? Date.now;
  let locked = false;
  /** Waiting for the screen to unlock, the latest per key. */
  const held = new Map<string, Notice>();
  /** The toast a notice put up: its notification's click closes it, as its dialog. */
  let toasted: { key: string; id: number } | null = null;

  const run = (call: CommandCall) =>
    void runInMainWindow(context, call.id, call.params);
  /**
   * A button: a window's command in the main window, brought forward; a
   * main command where it is, the window left as it is (a playbook run from
   * a notification), the user's while the main window exists (undoable).
   */
  const press = (call: CommandCall) =>
    COMMANDS[call.id].host === 'main'
      ? void commands.run(
          call.id,
          call.params,
          context.windows.get('main') ?? null,
        )
      : run(call);

  const close = (key: string) => {
    const waiting = stores.get('app.notices');
    if (waiting.some((notice) => notice.key === key))
      stores.set(
        'app.notices',
        waiting.filter((notice) => notice.key !== key),
      );
    if (toasted?.key !== key) return;
    if (stores.get('app.toast')?.id === toasted.id)
      stores.set('app.toast', null);
    toasted = null;
  };

  /** Its dialog: in place of one with its key, else after those waiting. */
  const ask = (notice: Notice) => {
    const waiting = stores.get('app.notices');
    const at = waiting.findIndex((one) => one.key === notice.key);
    stores.set(
      'app.notices',
      at < 0
        ? [...waiting, notice]
        : waiting.map((one, index) => (index === at ? notice : one)),
    );
  };

  const toast = (notice: Notice) => {
    const id = now();
    const { label, call } = noticeAction(notice);
    stores.set('app.toast', {
      id,
      message: noticeMessage(notice),
      action: { label, call },
    });
    toasted = { key: notice.key, id };
    setTimeout(() => {
      if (stores.get('app.toast')?.id === id) stores.set('app.toast', null);
    }, TOAST_MS);
  };

  const show = (notice: Notice) => {
    const prefs = stores.get('app.preferences');
    const at = now();
    const plan = planNotice(notice, {
      window: deps.window(),
      locked,
      notifyOff: prefs.notifyFor === 'off',
      quiet: inQuietHours(prefs.quietHours, at),
    });
    if (plan.dialog) ask(notice);
    if (plan.toast) toast(notice);
    if (plan.hold) held.set(notice.key, notice);
    if (plan.attention) outbound.attention(plan.attention);
    if (!plan.system) return;
    if (notice.history !== false)
      deps.history.add([
        {
          at,
          batch: at,
          title: notice.title,
          body: notice.body,
          issueKey: notice.issueKey,
        },
      ]);
    outbound.notify({
      key: notice.key,
      title: notice.title,
      body: notice.body ?? '',
      silent: prefs.sound === 'off',
      // Default: the system sound; "Subtle": a soft one (macOS).
      ...(prefs.sound === 'subtle' ? { sound: SUBTLE_SOUND } : {}),
      sticky: notice.sticky,
      // Where the system shows buttons (docs/plans/notifications.md › Buttons).
      actions: notice.actions?.map((action) => action.label),
      onClick: () => {
        close(notice.key);
        run(notice.open);
      },
      // Refused by the system (macOS: an app it doesn't trust to notify,
      // notifications off for Relay): on the Errors page, in its words.
      onFailed: (error) =>
        context.errors.record({
          source: 'notification',
          key: notice.issueKey ?? null,
          command: 'notify.post',
          message: refusal(notice.title, error, deps.packaged),
          ref: errorRefs.notification,
        }),
      onAction: (index) => {
        const action = notice.actions?.[index];
        if (!action) return;
        close(notice.key);
        press(action.call);
      },
    });
  };

  stores.define('app.notices', []);
  commands.handle('notify.post', (notice) => show(notice));
  commands.handle('notify.dismiss', ({ key }) => close(key));

  deps.power?.on('lock-screen', () => {
    locked = true;
  });
  deps.power?.on('unlock-screen', () => {
    locked = false;
    const waiting = [...held.values()];
    held.clear();
    for (const notice of waiting) show(notice);
  });
}
