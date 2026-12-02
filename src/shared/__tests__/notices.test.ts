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
  it('in front: the toast; the notification only when it always shows', () => {
    expect(planNotice({ when: 'unfocused' }, here)).toEqual({
      system: false,
      toast: true,
      hold: false,
    });
    expect(planNotice({ when: 'always' }, here)).toEqual({
      system: true,
      toast: true,
      hold: false,
    });
  });

  it('away or hidden: the notification; only a sticky toast waits', () => {
    for (const window of ['unfocused', 'hidden'] as const) {
      expect(planNotice({ when: 'unfocused' }, { ...here, window })).toEqual({
        system: true,
        toast: false,
        hold: false,
      });
      expect(
        planNotice({ when: 'always', sticky: true }, { ...here, window }),
      ).toEqual({ system: true, toast: true, hold: false });
    }
  });

  it('locked: held for unlock, a sticky toast waiting meanwhile', () => {
    expect(planNotice({ when: 'always' }, { ...away, locked: true })).toEqual({
      system: false,
      toast: false,
      hold: true,
    });
    expect(
      planNotice({ when: 'always', sticky: true }, { ...away, locked: true }),
    ).toEqual({ system: false, toast: true, hold: true });
  });

  it('Notify for Off and quiet hours keep the notification, not the toast', () => {
    for (const off of [{ notifyOff: true }, { quiet: true }]) {
      expect(planNotice({ when: 'always' }, { ...here, ...off })).toEqual({
        system: false,
        toast: true,
        hold: false,
      });
      expect(
        planNotice({ when: 'always', sticky: true }, { ...away, ...off }),
      ).toEqual({ system: false, toast: true, hold: false });
      expect(
        planNotice({ when: 'always' }, { ...away, ...off, locked: true }),
      ).toEqual({ system: false, toast: false, hold: false });
    }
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
