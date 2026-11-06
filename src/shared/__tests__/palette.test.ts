import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../commands';
import {
  appliesToSelection,
  isCompletingOperator,
  issuesPaletteSelection,
  paletteIssue,
  paletteGroups,
  readPaletteQuery,
  recipeIssueKey,
  rememberRecent,
  selectionHeading,
  selectionCalls,
  selectionIssueKeys,
  selectionRowLabel,
  undoRowLabels,
  type PaletteSelection,
  type RankedRow,
} from '../palette';

const target = (
  overrides: Partial<PaletteSelection> = {},
): PaletteSelection => ({
  kinds: ['issue'],
  count: 1,
  key: 'APP-1',
  issueKeys: ['APP-1'],
  ...overrides,
});

const row = (id: string, overrides: Partial<RankedRow> = {}): RankedRow => ({
  id,
  section: 'go',
  context: '',
  label: id,
  global: true,
  ...overrides,
});

const ranking = {
  needle: '',
  words: '',
  recent: [],
  selectionTitle: 'APP-1',
};

describe('readPaletteQuery', () => {
  it('treats a leading > as commands only, matching what follows it', () => {
    expect(readPaletteQuery('  > Open')).toMatchObject({
      commandsOnly: true,
      needle: 'open',
      operators: false,
    });
  });

  it('highlights the words of an operator search, not the operators', () => {
    expect(readPaletteQuery('login from:me')).toMatchObject({
      commandsOnly: false,
      operators: true,
      words: 'login',
    });
  });

  it('never reads operators in a commands-only query', () => {
    expect(readPaletteQuery('> from:me').operators).toBe(false);
  });
});

describe('isCompletingOperator', () => {
  it('is on while the last word holds a colon', () => {
    expect(isCompletingOperator('login from:')).toBe(true);
    expect(isCompletingOperator('from:me login')).toBe(false);
  });
});

describe('appliesToSelection', () => {
  const never = () => false;
  const peek = COMMANDS['issue.peek'].palette!;

  it('needs the kind of thing selected', () => {
    expect(appliesToSelection('issue.peek', peek, target(), never)).toBe(true);
    expect(
      appliesToSelection(
        'issue.peek',
        peek,
        target({ kinds: ['rule'] }),
        never,
      ),
    ).toBe(false);
    expect(appliesToSelection('issue.peek', peek, null, never)).toBe(false);
  });

  it('leaves single-item commands out with several selected', () => {
    expect(
      appliesToSelection('issue.peek', peek, target({ count: 2 }), never),
    ).toBe(false);
  });

  it('leaves Open and Peek out on the issue’s own page', () => {
    expect(
      appliesToSelection('issue.peek', peek, target({ page: true }), never),
    ).toBe(false);
  });

  it('offers a suggestion’s commands only while one waits', () => {
    const palette = COMMANDS['issue.showSuggestion'].palette!;
    const id = 'issue.showSuggestion';
    expect(appliesToSelection(id, palette, target(), never)).toBe(false);
    expect(
      appliesToSelection(id, palette, target(), (key) => key === 'APP-1'),
    ).toBe(true);
  });

  it('offers a draft’s commands only with a draft selected', () => {
    const palette = COMMANDS['issue.publishDraftAndOpen'].palette!;
    const id = 'issue.publishDraftAndOpen';
    expect(appliesToSelection(id, palette, target(), never)).toBe(false);
    expect(
      appliesToSelection(
        id,
        palette,
        target({ issueKeys: ['APP-1', 'D-1'], count: 2 }),
        never,
      ),
    ).toBe(true);
  });
});

describe('selectionIssueKeys', () => {
  it('stops at five issues: a stray Enter never opens dozens', () => {
    const keys = Array.from({ length: 9 }, (_, i) => `APP-${i}`);
    const selection = target({ issueKeys: keys, count: 9 });
    expect(selectionIssueKeys('issue.peek', selection)).toHaveLength(5);
  });

  it('runs a draft’s command on the drafts alone', () => {
    const selection = target({ issueKeys: ['APP-1', 'D-1'], count: 2 });
    expect(selectionIssueKeys('issue.publishDraftAndOpen', selection)).toEqual([
      'D-1',
    ]);
  });
});

describe('selectionRowLabel', () => {
  it('names one issue, and falls back to the title for several', () => {
    const label = 'Open {key} in Browser';
    expect(selectionRowLabel(label, 'Open', ['APP-1'])).toBe(
      'Open APP-1 in Browser',
    );
    expect(selectionRowLabel(label, 'Open', ['APP-1', 'APP-2'])).toBe('Open');
  });
});

describe('undoRowLabels', () => {
  it('names what would be undone, and hides what can’t be', () => {
    expect(
      undoRowLabels({ canUndo: true, canRedo: false, undoLabel: 'Mark done' }),
    ).toEqual({ 'app.undo': 'Undo Mark done', 'app.redo': null });
  });

  it('says plain Redo when the step has no label', () => {
    expect(undoRowLabels({ canUndo: false, canRedo: true })['app.redo']).toBe(
      'Redo',
    );
  });
});

describe('selection helpers', () => {
  it('heads the selection by its count, key or title', () => {
    expect(selectionHeading(null)).toBe('');
    expect(selectionHeading(target({ count: 3 }))).toBe('3 selected');
    expect(selectionHeading(target({ key: undefined, title: 'A rule' }))).toBe(
      'A rule',
    );
  });

  it('runs recipes on one issue only', () => {
    expect(recipeIssueKey(target())).toBe('APP-1');
    expect(recipeIssueKey(target({ count: 2 }))).toBeUndefined();
    expect(recipeIssueKey(target({ kinds: ['rule'] }))).toBeUndefined();
  });
});

describe('rememberRecent', () => {
  it('puts the latest first, once, and keeps a few', () => {
    expect(rememberRecent(['a', 'b'], 'b')).toEqual(['b', 'a']);
    expect(rememberRecent(['a', 'b', 'c', 'd', 'e', 'f'], 'g')).toHaveLength(6);
  });
});

describe('paletteGroups', () => {
  it('lists each plugin’s rows under a section named after it, after the app’s', () => {
    const plugin = row('Count My Open Issues', {
      section: 'plugin:issue-tools',
      sectionTitle: 'Issue Tools',
    });
    const groups = paletteGroups([plugin, row('Inbox')], ranking);
    expect(groups.map((group) => group.title)).toEqual([
      'Go to',
      'Issue Tools',
    ]);
    const typed = paletteGroups([plugin, row('Inbox')], {
      ...ranking,
      needle: 'count',
    });
    expect(typed.map((group) => group.title)).toEqual(['Issue Tools']);
  });

  it('leads with recently run commands, out of their sections', () => {
    const groups = paletteGroups([row('Inbox'), row('Rules')], {
      ...ranking,
      recent: ['Rules'],
    });
    expect(groups.map((group) => group.title)).toEqual(['Recent', 'Go to']);
    expect(groups[0].rows.map((r) => r.id)).toEqual(['Rules']);
    expect(groups[1].rows.map((r) => r.id)).toEqual(['Inbox']);
  });

  it('only leads with global commands, and at most three', () => {
    const rows = ['a', 'b', 'c', 'd'].map((id) => row(id));
    const local = row('e', { global: false, section: 'selection' });
    const groups = paletteGroups([...rows, local], {
      ...ranking,
      recent: ['e', 'a', 'b', 'c', 'd'],
    });
    const recent = groups.find((group) => group.id === 'recent');
    expect(recent?.rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('leaves out what doesn’t match and marks what does', () => {
    const groups = paletteGroups([row('Inbox'), row('Rules')], {
      ...ranking,
      needle: 'inb',
      words: 'inb',
    });
    expect(groups[0].rows).toEqual([
      expect.objectContaining({ id: 'Inbox', match: [0, 3] }),
    ]);
    expect(groups).toHaveLength(1);
  });

  it('puts the section with the best match first', () => {
    const rows = [
      row('New Inbox', { section: 'view' }),
      row('Inbox', { section: 'rules' }),
    ];
    const groups = paletteGroups(rows, {
      ...ranking,
      needle: 'inbox',
      words: 'inbox',
    });
    expect(groups.map((group) => group.id)).toEqual(['rules', 'view']);
  });

  it('keeps an issue found elsewhere, below better matches', () => {
    const rows = [
      row('Login fails', { section: 'issues', context: 'APP-1' }),
      row('Crash', { section: 'issues', context: 'APP-2' }),
    ];
    const groups = paletteGroups(rows, {
      ...ranking,
      needle: 'login',
      words: 'login',
    });
    expect(groups[0].rows.map((r) => r.label)).toEqual([
      'Login fails',
      'Crash',
    ]);
  });

  it('counts an issue’s key as a prefix match', () => {
    const rows = [
      row('Other', { section: 'issues', context: 'APP-2' }),
      row('Keyed', { section: 'issues', context: 'APP-1', issueKey: 'APP-1' }),
    ];
    const groups = paletteGroups(rows, {
      ...ranking,
      needle: 'app-1',
      words: 'app-1',
    });
    expect(groups[0].rows[0].label).toBe('Keyed');
  });

  it('ranks an operator being completed above every match', () => {
    const rows = [
      row('from:me', { section: 'operators', first: true, global: false }),
      row('From', { section: 'go' }),
    ];
    const groups = paletteGroups(rows, {
      ...ranking,
      needle: 'from',
      words: 'from',
    });
    expect(groups[0].id).toBe('operators');
  });
});

describe('issuesPaletteSelection', () => {
  it('publishes nothing with nothing picked', () => {
    expect(issuesPaletteSelection([])).toBeNull();
  });

  it('names the first, and runs on each issue once', () => {
    const selection = issuesPaletteSelection([
      { key: 'PAY-1', type: 'Bug', title: 'One' },
      { key: 'PAY-1', title: 'Again' },
      { key: 'PAY-2' },
      { title: 'A worklog check, no issue' },
    ]);
    expect(selection).toEqual({
      kinds: ['issue'],
      count: 4,
      key: 'PAY-1',
      type: 'Bug',
      title: 'One',
      issueKeys: ['PAY-1', 'PAY-2'],
    });
  });

  it('takes the kinds that apply, and marks the page’s own issue', () => {
    const epic = paletteIssue({ key: 'E-1', type: 'Epic', summary: 'Pay' });
    expect(
      issuesPaletteSelection([epic], { kinds: ['inboxItem'], page: true }),
    ).toMatchObject({ kinds: ['inboxItem'], title: 'Pay', page: true });
    expect(issuesPaletteSelection([epic])?.page).toBeUndefined();
  });
});

describe('selectionCalls', () => {
  const assignee = COMMANDS['issue.changeAssignee'].palette!;

  it('opens one field menu for all of several selected issues', () => {
    const keys = Array.from({ length: 7 }, (_, i) => `APP-${i}`);
    const selection = target({ issueKeys: keys, count: 7 });
    expect(
      appliesToSelection(
        'issue.changeAssignee',
        assignee,
        selection,
        () => false,
      ),
    ).toBe(true);
    expect(selectionCalls('issue.changeAssignee', assignee, selection)).toEqual(
      [{ id: 'issue.changeAssignee', params: { key: 'APP-0', keys } }],
    );
  });

  it('opens one issue’s own menu for one', () => {
    expect(selectionCalls('issue.changeAssignee', assignee, target())).toEqual([
      { id: 'issue.changeAssignee', params: { key: 'APP-1' } },
    ]);
  });

  it('runs any other command once per issue', () => {
    const selection = target({ issueKeys: ['APP-1', 'APP-2'], count: 2 });
    const palette = COMMANDS['issue.assignToMe'].palette!;
    expect(selectionCalls('issue.assignToMe', palette, selection)).toEqual([
      { id: 'issue.assignToMe', params: { key: 'APP-1' } },
      { id: 'issue.assignToMe', params: { key: 'APP-2' } },
    ]);
  });
});
