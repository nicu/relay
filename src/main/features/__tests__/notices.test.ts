import { describe, expect, it } from 'vitest';
import type { Notice, WindowFocus } from '../../../shared/notices';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import type { Toast } from '../../../shared/undo';
import { refusal, registerNotices } from '../notices';

function setup(window: WindowFocus) {
  const stores = new Map<string, unknown>([
    ['app.preferences', DEFAULT_PREFERENCES],
  ]);
  const handled = new Map<string, (params: never) => void>();
  const handlers = new Map<string, (params: Notice) => void>();
  const power = new Map<string, () => void>();
  const shown: {
    key: string;
    title: string;
    actions?: string[];
    onClick(): void;
    onAction?(index: number): void;
  }[] = [];
  const attended: string[] = [];
  const windowsOpened = { count: 0 };
  const history: { title: string }[] = [];
  const ran: { id: string; params: unknown }[] = [];
  const focus = { window };
  registerNotices(
    {
      commands: {
        handle: (id: string, fn: (params: never) => void) => {
          handled.set(id, fn);
          if (id === 'notify.post')
            handlers.set(id, fn as (params: Notice) => void);
        },
        run: async (id: string, params: unknown) =>
          void ran.push({ id, params }),
      },
      stores: {
        define: (id: string, value: unknown) => void stores.set(id, value),
        get: (id: string) => stores.get(id),
        set: (id: string, value: unknown) => void stores.set(id, value),
      },
      outbound: {
        notify: (note: (typeof shown)[number]) => shown.push(note),
        attention: (level: string) => attended.push(level),
      },
      // The main window, there and loaded.
      windows: {
        get: () => ({ webContents: { isLoading: () => false } }),
        open: () => {
          windowsOpened.count++;
          return { webContents: { isLoading: () => false } };
        },
      },
    } as never,
    {
      window: () => focus.window,
      history: { add: (entries) => void history.push(...entries) },
      power: { on: (event, listener) => void power.set(event, listener) },
      now: () => 1000,
    },
  );
  const post = (notice: Notice) => handlers.get('notify.post')!(notice);
  const toast = () => stores.get('app.toast') as Toast | null | undefined;
  const asking = () =>
    (stores.get('app.notices') as Notice[]).map((n) => n.key);
  const dismiss = (key: string) =>
    (handled.get('notify.dismiss') as (params: { key: string }) => void)({
      key,
    });
  return {
    post,
    toast,
    asking,
    dismiss,
    shown,
    history,
    ran,
    power,
    focus,
    attended,
    windowsOpened,
  };
}

const branch: Notice = {
  key: 'git:branch:INS-7:ins-7-refunds',
  title: 'Start work on INS-7?',
  message: 'INS-7 has a new branch. Run “Start work”?',
  open: { id: 'playbooks.open', params: { id: 'start-work', key: 'INS-7' } },
  actions: [
    {
      label: 'Run Start work',
      call: {
        id: 'playbooks.open',
        params: { id: 'start-work', key: 'INS-7' },
      },
    },
  ],
  when: 'always',
  sticky: true,
  attention: 'once',
};
const update: Notice = {
  key: 'rules:1',
  title: 'INS-7 Refunds',
  body: 'Misi changed status',
  open: { id: 'issues.peek', params: { key: 'INS-7' } },
  when: 'unfocused',
};

describe('notify.post', () => {
  it('in front: an update is only the toast, with Open', () => {
    const { post, toast, shown } = setup('focused');
    post(update);
    expect(shown).toEqual([]);
    expect(toast()).toMatchObject({
      message: 'INS-7 Refunds · Misi changed status',
      action: { label: 'Open', call: update.open },
    });
  });

  it('in front, one that asks: only its dialog, until dismissed', () => {
    const { post, toast, shown, asking, dismiss } = setup('focused');
    post(branch);
    expect(shown).toEqual([]);
    expect(toast()).toBeUndefined();
    expect(asking()).toEqual([branch.key]);
    // Posted again: the same dialog, not a second one.
    post(branch);
    post({ ...branch, key: 'timer:1' });
    expect(asking()).toEqual([branch.key, 'timer:1']);
    dismiss(branch.key);
    expect(asking()).toEqual(['timer:1']);
  });

  it('away: a notification, kept in the history, whose click opens it and closes its dialog', async () => {
    const { post, toast, shown, history, ran, asking } = setup('unfocused');
    post(branch);
    expect(shown.map((note) => note.key)).toEqual([branch.key]);
    expect(history.map((entry) => entry.title)).toEqual([branch.title]);
    expect(toast()).toBeUndefined();
    expect(asking()).toEqual([branch.key]);
    shown[0].onClick();
    expect(asking()).toEqual([]);
    await Promise.resolve();
    expect(ran).toEqual([{ id: 'playbooks.open', params: branch.open.params }]);
  });

  it('a notice that keeps its own history adds none', () => {
    const { post, history } = setup('hidden');
    post({ ...update, history: false });
    expect(history).toEqual([]);
  });

  it('locked: held, then shown on unlock', () => {
    const { post, shown, power } = setup('unfocused');
    power.get('lock-screen')!();
    post(update);
    expect(shown).toEqual([]);
    power.get('unlock-screen')!();
    expect(shown.map((note) => note.key)).toEqual([update.key]);
  });

  it('away: its buttons on the notification, each running its command; the dock bounces', () => {
    const { post, shown, ran, attended, asking } = setup('hidden');
    post(branch);
    expect(shown[0].actions).toEqual(['Run Start work']);
    expect(attended).toEqual(['once']);
    shown[0].onAction?.(0);
    expect(asking()).toEqual([]);
    expect(ran).toEqual([
      { id: 'playbooks.open', params: { id: 'start-work', key: 'INS-7' } },
    ]);
  });

  it('a main command’s button runs where it is, the window left as it is', () => {
    const { post, shown, ran, windowsOpened } = setup('hidden');
    post({
      ...update,
      actions: [
        {
          label: 'Undo',
          call: {
            id: 'app.undoSince',
            params: { after: 2, through: 4, label: 'Start work on INS-7' },
          },
        },
      ],
    });
    shown[0].onAction?.(0);
    expect(ran).toEqual([
      {
        id: 'app.undoSince',
        params: { after: 2, through: 4, label: 'Start work on INS-7' },
      },
    ]);
    expect(windowsOpened.count).toBe(0);
    // The click, the deep link, brings it forward.
    shown[0].onClick();
    expect(windowsOpened.count).toBe(1);
  });

  it('in front: nothing bounces', () => {
    const { post, attended } = setup('focused');
    post(branch);
    expect(attended).toEqual([]);
  });
});

describe('a notification the system refused', () => {
  it('says where to allow it when macOS doesn’t, else as the system said', () => {
    const notAllowed =
      'The operation couldn’t be completed. (UNErrorDomain error 1.)';
    expect(refusal('Start work on INS-7?', notAllowed)).toContain(
      'Allow them in System Settings › Notifications',
    );
    // `npm start`: macOS never asks an ad-hoc-signed Electron, so it says how to sign it.
    expect(refusal('Start work on INS-7?', notAllowed, false)).toContain(
      'Development build on macOS',
    );
    expect(refusal('X', 'Something else.')).toBe(
      'The system didn’t show the notification “X”: Something else.',
    );
  });
});
