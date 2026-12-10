// Notices (docs/plans/notifications.md): one way to tell the user something,
// `notify.post`. Whether it shows as a desktop notification, the window's
// dialog or toast, or waits, is decided here from the window's state, so
// main and tests decide alike.

import type { CommandCall } from './commands';

/** A button: a command by id, as ⌘K would run it. */
export interface NoticeAction {
  label: string;
  call: CommandCall;
}

/** Drawing the eye to Relay itself: a bounce or flash once, or until it's in front. */
export type NoticeAttention = 'once' | 'until-focused';

/** When a notice shows outside the window. */
export type NoticeWhen = 'unfocused' | 'always';

/** Something to tell the user, and what clicking it does. */
export interface Notice {
  /** Replaces the notice showing with the same key (`branch:PAY-12:pay-12-x`). */
  key: string;
  title: string;
  body?: string;
  /** The toast's text when it should read otherwise than title and body. */
  message?: string;
  /** What a click does: the deep link, run in the main window. */
  open: CommandCall;
  /** Buttons; the toast shows the first (else Open). */
  actions?: NoticeAction[];
  /** `unfocused`: only while no Relay window is focused; `always`: also then. */
  when: NoticeWhen;
  /**
   * It asks for an answer: in the window it's a dialog, never a toast, that
   * stays until acted on or dismissed (`app.notices`), waiting while away;
   * while Relay is in front it's only that dialog.
   */
  sticky?: boolean;
  /** While Relay isn't in front: the dock bounces, the taskbar flashes. */
  attention?: NoticeAttention;
  /** The issue it's about, for the history. */
  issueKey?: string;
  /** Kept in the notifications history (false: the caller keeps its own, as rules do). */
  history?: boolean;
}

/** Relay's windows: one focused, the main one showing behind others, or none showing. */
export type WindowFocus = 'focused' | 'unfocused' | 'hidden';

/** What `planNotice` decides from. */
export interface NoticeConditions {
  window: WindowFocus;
  /** The screen is locked: nobody would see it. */
  locked: boolean;
  /** Settings › Notifications › Notify for is Off. */
  notifyOff: boolean;
  /** Inside quiet hours. */
  quiet: boolean;
}

/** How a notice shows. */
export interface NoticePlan {
  /** A desktop notification now. */
  system: boolean;
  /** The window's dialog (`app.notices`), for a sticky notice. */
  dialog: boolean;
  /** The window's toast, for any other. */
  toast: boolean;
  /** Kept until the screen unlocks, then decided again. */
  hold: boolean;
  /** The dock's bounce or the taskbar's flash; null: none. */
  attention: NoticeAttention | null;
}

/**
 * A sticky notice is the window's dialog, whatever its state: in front it's
 * only that; away (the window behind others or hidden) the notification
 * too, the dialog waiting for the user's return; locked, held for unlock
 * (the dialog still waits). Any other notice: in front the toast, and the
 * notification only for `always`; away the notification. Notify for Off
 * and quiet hours keep the notification, never the dialog or toast.
 * Attention only while away and outside quiet hours: it's separate from
 * notifications, so Notify for Off keeps it.
 */
export function planNotice(
  notice: Pick<Notice, 'when' | 'sticky' | 'attention'>,
  { window, locked, notifyOff, quiet }: NoticeConditions,
): NoticePlan {
  const sticky = !!notice.sticky;
  const allowed = !notifyOff && !quiet;
  // Held: decided again on unlock, attention then.
  if (locked)
    return {
      system: false,
      dialog: sticky,
      toast: false,
      hold: allowed || (!quiet && !!notice.attention),
      attention: null,
    };
  if (window === 'focused')
    return {
      system: !sticky && allowed && notice.when === 'always',
      dialog: sticky,
      toast: !sticky,
      hold: false,
      attention: null,
    };
  return {
    system: allowed,
    dialog: sticky,
    toast: false,
    hold: false,
    attention: quiet ? null : (notice.attention ?? null),
  };
}

/** The toast's text: its own, else title and body. */
export const noticeMessage = (notice: Notice) =>
  notice.message ??
  (notice.body ? `${notice.title} · ${notice.body}` : notice.title);

/** The toast's button, the dialog's confirm: the first action, else Open. */
export const noticeAction = (notice: Notice): NoticeAction =>
  notice.actions?.[0] ?? { label: 'Open', call: notice.open };
