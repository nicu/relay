import { describe, expect, it } from 'vitest';
import {
  noticeAction,
  noticeMessage,
  planNotice,
  type Notice,
  type NoticeConditions,
} from '../notices';

const here: NoticeConditions = {
  window: 'focused',
  locked: false,
  notifyOff: false,
  quiet: false,
};
const away: NoticeConditions = { ...here, window: 'unfocused' };

describe('planNotice', () => {
  const none = { attention: null };

  it('in front: the toast; the notification only when it always shows', () => {
    expect(planNotice({ when: 'unfocused' }, here)).toEqual({
      system: false,
      dialog: false,
      toast: true,
      hold: false,
      ...none,
    });
    expect(planNotice({ when: 'always', attention: 'once' }, here)).toEqual({
      system: true,
      dialog: false,
      toast: true,
      hold: false,
      ...none,
    });
  });

  it('in front, one that asks: only its dialog, never a toast or notification', () => {
    expect(
      planNotice({ when: 'always', sticky: true, attention: 'once' }, here),
    ).toEqual({
      system: false,
      dialog: true,
      toast: false,
      hold: false,
      ...none,
    });
  });

  it('away or hidden: the notification and its attention; only a dialog waits', () => {
    for (const window of ['unfocused', 'hidden'] as const) {
      expect(planNotice({ when: 'unfocused' }, { ...here, window })).toEqual({
        system: true,
        dialog: false,
        toast: false,
        hold: false,
        ...none,
      });
      expect(
        planNotice(
          { when: 'always', sticky: true, attention: 'until-focused' },
          { ...here, window },
        ),
      ).toEqual({
        system: true,
        dialog: true,
        toast: false,
        hold: false,
        attention: 'until-focused',
      });
    }
  });

  it('locked: held for unlock, a dialog waiting meanwhile', () => {
    expect(planNotice({ when: 'always' }, { ...away, locked: true })).toEqual({
      system: false,
      dialog: false,
      toast: false,
      hold: true,
      ...none,
    });
    expect(
      planNotice({ when: 'always', sticky: true }, { ...away, locked: true }),
    ).toEqual({
      system: false,
      dialog: true,
      toast: false,
      hold: true,
      ...none,
    });
  });

  it('Notify for Off and quiet hours keep the notification, not the toast or dialog', () => {
    for (const off of [{ notifyOff: true }, { quiet: true }]) {
      expect(planNotice({ when: 'always' }, { ...here, ...off })).toEqual({
        system: false,
        dialog: false,
        toast: true,
        hold: false,
        ...none,
      });
      expect(
        planNotice({ when: 'always', sticky: true }, { ...away, ...off }),
      ).toEqual({
        system: false,
        dialog: true,
        toast: false,
        hold: false,
        ...none,
      });
      expect(
        planNotice({ when: 'always' }, { ...away, ...off, locked: true }),
      ).toEqual({
        system: false,
        dialog: false,
        toast: false,
        hold: false,
        ...none,
      });
    }
  });

  it('attention is its own: Notify for Off keeps it, quiet hours don’t', () => {
    const asks = { when: 'always', attention: 'once' } as const;
    expect(planNotice(asks, { ...away, notifyOff: true })).toMatchObject({
      system: false,
      attention: 'once',
    });
    // Locked with notifications off: held for its attention on unlock.
    expect(
      planNotice(asks, { ...away, notifyOff: true, locked: true }),
    ).toMatchObject({ hold: true, attention: null });
    expect(planNotice(asks, { ...away, quiet: true })).toMatchObject({
      attention: null,
    });
  });
});

describe('the toast', () => {
  const notice: Notice = {
    key: 'k',
    title: 'Start work on PAY-12?',
    body: 'PAY-12 has a new branch.',
    open: { id: 'nav.open', params: { page: 'inbox' } },
    when: 'always',
  };

  it('reads its own message, else title and body', () => {
    expect(noticeMessage(notice)).toBe(
      'Start work on PAY-12? · PAY-12 has a new branch.',
    );
    expect(noticeMessage({ ...notice, body: undefined })).toBe(
      'Start work on PAY-12?',
    );
    expect(noticeMessage({ ...notice, message: 'Run it?' })).toBe('Run it?');
  });

  it('offers the first action, else Open', () => {
    expect(noticeAction(notice)).toEqual({ label: 'Open', call: notice.open });
    const run = {
      label: 'Run Start work',
      call: {
        id: 'playbooks.open' as const,
        params: { id: 'start', key: 'PAY-12' },
      },
    };
    expect(noticeAction({ ...notice, actions: [run] })).toBe(run);
  });
});
