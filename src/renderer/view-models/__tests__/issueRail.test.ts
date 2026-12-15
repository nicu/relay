import { describe, expect, it, vi } from 'vitest';
import { MockIssueDetails } from '../../../test/mocks/issue-models.mock';
import {
  MockIssue,
  MockIssueDevelopment,
  MockIssuePerson,
  MockIssueRef,
  MockIssueWebLink,
} from '../../../test/mocks/models.mock';
import { MockEpicRelease } from '../../../test/mocks/src/shared/epic.mock';
import type { IssueDetails } from '../../../shared/data/queries';
import type { RailFieldEditor } from '../../hooks/useRailFieldEditor';
import {
  type FieldView,
  checksStatus,
  devRowIcon,
  fieldRows,
  devRowViews,
  epicFieldViews,
  fieldActionTitle,
  fieldChanges,
  issueFieldViews,
  linkView,
  releaseView,
} from '../issueRail';

const editor = (edit: RailFieldEditor['edit'] = null): RailFieldEditor => ({
  edit,
  start: vi.fn(),
  change: vi.fn(),
  commit: vi.fn(),
  cancel: vi.fn(),
});

const actions = (rail = editor()) => ({
  change: () => () => undefined,
  editor: rail,
});

const details = (overrides: Partial<IssueDetails> = {}) =>
  MockIssueDetails({
    issue: MockIssue({ status: { id: '1', name: 'To Do', category: 'new' } }),
    assignee: undefined,
    reporter: undefined,
    epicChoices: [],
    canSprint: false,
    hasStartDate: false,
    points: null,
    labels: [],
    fixVersions: [],
    ...overrides,
  });

const field = (fields: FieldView[], label: string) =>
  fields.find((row) => row.label === label);

describe('linkView', () => {
  const brand = (host: string, url = 'https://x') =>
    linkView(MockIssueWebLink({ host, url }));

  it('knows the services by host', () => {
    expect(brand('www.figma.com')).toMatchObject({
      brand: 'figma',
      letter: 'F',
    });
    expect(brand('team.slack.com')).toMatchObject({ brand: 'slack' });
    expect(brand('docs.google.com')).toMatchObject({ brand: 'google' });
    expect(brand('notion.site')).toMatchObject({ brand: 'notion' });
  });

  it('tells Confluence from Jira', () => {
    const host = 'acme.atlassian.net';
    expect(brand(host, 'https://a/wiki/x').letter).toBe('C');
    expect(brand(host, 'https://a/browse/x').letter).toBe('J');
  });

  it('gives anything else its host’s first letter', () => {
    expect(brand('example.org')).toMatchObject({ brand: 'other', letter: 'E' });
    expect(brand('')).toMatchObject({ letter: '?' });
  });

  it('leaves the site out when the title already says it', () => {
    const view = (title: string) =>
      linkView(MockIssueWebLink({ title, host: 'dev.example.com' }));
    expect(view('dev.example.com/experiences/42').meta).toBe('');
    expect(view('Dev.Example.com')).toMatchObject({ meta: '' });
    expect(view('Launch checklist').meta).toBeUndefined();
  });
});

describe('devRowViews', () => {
  const none = MockIssueDevelopment({
    branches: [],
    pullRequests: [],
    commits: { count: 0 },
    builds: undefined,
  });
  const open = (url?: string) => (url ? () => undefined : undefined);
  const rows = (dev: Partial<typeof none>) =>
    devRowViews({ ...none, ...dev }, 1000, open);

  it('has no rows with nothing from Jira', () => {
    expect(rows({})).toEqual([]);
  });

  it('shows an open PR’s review, a closed one’s end', () => {
    const pr = { id: '12', title: 'Fix', status: 'open' as const };
    const [reviewed] = rows({
      pullRequests: [{ ...pr, review: 'approved' as const }],
    });
    expect(reviewed).toMatchObject({
      label: '#12 Fix',
      pill: { label: 'Approved' },
    });
    const [merged] = rows({ pullRequests: [{ ...pr, status: 'merged' }] });
    expect(merged.pill?.label).toBe('Merged');
  });

  it('keeps a PR’s own # in its label', () => {
    const [row] = rows({
      pullRequests: [{ id: '#7', title: 'Fix', status: 'open' }],
    });
    expect(row.label).toBe('#7 Fix');
  });

  it('counts commits', () => {
    const [row] = rows({ commits: { count: 2 } });
    expect(row).toMatchObject({ kind: 'commits', label: '2 commits' });
  });

  it('says how the checks went', () => {
    const [passed] = rows({ builds: { total: 3, passed: 3, failed: 0 } });
    expect(passed).toMatchObject({
      label: 'Checks passed',
      meta: '3 / 3',
      ok: true,
    });
    const [failed] = rows({ builds: { total: 3, passed: 1, failed: 2 } });
    expect(failed).toMatchObject({ label: '2 checks failed', ok: false });
  });

  it('opens only what has a URL', () => {
    const [linked, bare] = rows({
      branches: [{ name: 'a', url: 'https://x' }, { name: 'b' }],
    });
    expect(linked.onOpen).toBeDefined();
    expect(bare.onOpen).toBeUndefined();
  });

  it('draws commits with the commit icon and checks by whether they passed', () => {
    expect(devRowIcon('commits')).toBe('commit');
    expect(devRowIcon('branch')).toBe('branch');
    expect(checksStatus(true)).toBe('ready');
    expect(checksStatus(false)).toBe('failedQA');
  });
});

describe('releaseView', () => {
  it('is shipped once every issue is done, current until then', () => {
    expect(
      releaseView(MockEpicRelease({ name: '1.0', done: 3, total: 4 })),
    ).toEqual({
      name: '1.0',
      meta: '3/4',
      place: { role: 'current', late: false },
    });
    expect(releaseView(MockEpicRelease({ done: 4, total: 4 })).place.role).toBe(
      'recent',
    );
  });
});

describe('issueFieldViews', () => {
  it('a fix version opens its release, where releases open', () => {
    const data = details({ fixVersions: ['FE - 3.8.0', 'FE - 3.8.3'] });
    expect(field(issueFieldViews(data, actions()), 'Fix version')?.opens).toBe(
      undefined,
    );
    const opened: string[] = [];
    const fixVersion = field(
      issueFieldViews(data, {
        ...actions(),
        openRelease: (name) => opened.push(name),
      }),
      'Fix version',
    );
    expect(fixVersion?.opens?.map((o) => o.name)).toEqual([
      'FE - 3.8.0',
      'FE - 3.8.3',
    ]);
    fixVersion?.opens?.[1]?.onOpen();
    expect(opened).toEqual(['FE - 3.8.3']);
  });

  it('the epic’s value previews the epic, with no tooltip of its own', () => {
    const data = details({
      issue: MockIssue({
        status: { id: '1', name: 'To Do', category: 'new' },
        epic: { key: 'NW-100', summary: 'Supplier portal' },
      }),
      epicChoices: [{ key: 'NW-100', summary: 'Supplier portal' }],
    });
    const previewed: (string | null)[] = [];
    const fields = issueFieldViews(data, {
      ...actions(),
      preview: (key) => (element) => previewed.push(element && key),
    });
    const epic = field(fields, 'Epic');
    epic?.onPreview?.({} as Element);
    expect(previewed).toEqual(['NW-100']);
    expect(fieldRows(fields).find((row) => row.label === 'Epic')?.title).toBe(
      undefined,
    );
    expect(field(issueFieldViews(data, actions()), 'Epic')?.onPreview).toBe(
      undefined,
    );
  });

  it('a field its screen lacks shows, and offers no change', () => {
    const data = details({ dueDate: '2026-11-30' });
    const fields = issueFieldViews(data, {
      ...actions(),
      offScreen: ['reporter', 'duedate'],
    });
    expect(field(fields, 'Reporter')?.onChange).toBeUndefined();
    expect(field(fields, 'Due')).toMatchObject({ value: '2026-11-30' });
    expect(field(fields, 'Due')?.onChange).toBeUndefined();
    expect(field(fields, 'Assignee')?.onChange).toBeDefined();
    expect(field(fields, 'Priority')?.onChange).toBeDefined();
  });

  it('says You and shows the face of a person', () => {
    const me = MockIssuePerson({ isMe: true });
    const fields = issueFieldViews(details({ assignee: me }), actions());
    expect(field(fields, 'Assignee')).toMatchObject({
      value: 'You',
      person: me,
    });
  });

  it('says Unassigned and None for nobody', () => {
    const fields = issueFieldViews(details(), actions());
    expect(field(fields, 'Assignee')?.value).toBe('Unassigned');
    expect(field(fields, 'Reporter')?.value).toBe('None');
  });

  it('shows Epic and Sprint only with a value or a way to change them', () => {
    const none = issueFieldViews(details(), actions());
    expect(field(none, 'Epic')).toBeUndefined();
    expect(field(none, 'Sprint')).toBeUndefined();
    const chosen = issueFieldViews(
      details({
        issue: MockIssue({ epic: MockIssueRef({ summary: 'Payments' }) }),
        sprint: 'S1',
      }),
      actions(),
    );
    expect(field(chosen, 'Epic')).toMatchObject({ value: 'Payments' });
    expect(field(chosen, 'Epic')?.onChange).toBeUndefined();
    expect(field(chosen, 'Sprint')?.onChange).toBeUndefined();
  });

  it('shows an empty Fix version only while its project has a release', () => {
    const none = issueFieldViews(details(), { ...actions(), versions: false });
    expect(field(none, 'Fix version')).toBeUndefined();
    const some = issueFieldViews(details(), { ...actions(), versions: true });
    expect(field(some, 'Fix version')).toBeDefined();
    // Not known yet: shown.
    expect(
      field(issueFieldViews(details(), actions()), 'Fix version'),
    ).toBeDefined();
    const set = issueFieldViews(details({ fixVersions: ['4.2'] }), {
      ...actions(),
      versions: false,
    });
    expect(field(set, 'Fix version')?.value).toBe('4.2');
  });

  it('shows no empty Priority the site won’t let you set', () => {
    const off = issueFieldViews(details({ priority: undefined }), {
      ...actions(),
      offScreen: ['priority'],
    });
    expect(field(off, 'Priority')).toBeUndefined();
    const settable = issueFieldViews(
      details({ priority: undefined }),
      actions(),
    );
    expect(field(settable, 'Priority')?.value).toBe('None');
  });

  it('prefers Points to the Estimate', () => {
    const both = issueFieldViews(
      details({ points: { value: 3 }, estimate: '2h' }),
      actions(),
    );
    expect(field(both, 'Points')?.value).toBe('3');
    expect(field(both, 'Estimate')).toBeUndefined();
    const estimate = issueFieldViews(details({ estimate: '2h' }), actions());
    expect(field(estimate, 'Estimate')?.value).toBe('2h');
  });

  it('shows Start when set, read-only where the site has no such field', () => {
    const fields = issueFieldViews(
      details({ startDate: '2026-11-01' }),
      actions(),
    );
    expect(field(fields, 'Start')).toMatchObject({ value: '2026-11-01' });
    expect(field(fields, 'Start')?.onChange).toBeUndefined();
  });

  it('turns the row being edited into its field', () => {
    const rail = editor({ field: 'labels', value: 'a b' });
    const fields = issueFieldViews(details(), actions(rail));
    expect(field(fields, 'Labels')?.editing).toMatchObject({
      value: 'a b',
      type: 'text',
      placeholder: 'frontend api-v2',
    });
    expect(field(fields, 'Due')?.editing).toBeUndefined();
  });

  it('starts editing from what is there', () => {
    const rail = editor();
    const fields = issueFieldViews(
      details({ labels: ['a', 'b'] }),
      actions(rail),
    );
    field(fields, 'Labels')?.onChange?.();
    expect(rail.start).toHaveBeenCalledWith('labels', 'a b');
  });
});

describe('epicFieldViews', () => {
  const now = new Date(2026, 10, 1, 12).getTime();

  it('lists Lead, Target and Labels, and Start only when it has one', () => {
    const fields = epicFieldViews(details(), actions(), now);
    expect(fields.map((row) => row.label)).toEqual([
      'Lead',
      'Target',
      'Labels',
    ]);
    expect(field(fields, 'Lead')?.value).toBe('None');
    expect(field(fields, 'Target')?.value).toBe('None');
  });

  it('words its days', () => {
    const fields = epicFieldViews(
      details({ dueDate: '2026-11-14', hasStartDate: true }),
      actions(),
      now,
    );
    expect(field(fields, 'Target')?.value).not.toBe('2026-11-14');
    expect(field(fields, 'Start')?.value).toBe('None');
  });
});

describe('fieldActionTitle', () => {
  it('names the change, unless being edited or fixed', () => {
    const onChange = () => undefined;
    expect(fieldActionTitle({ label: 'Status', value: 'x', onChange })).toBe(
      'Change status',
    );
    expect(fieldActionTitle({ label: 'Type', value: 'x' })).toBeUndefined();
    expect(
      fieldActionTitle({
        label: 'Labels',
        value: 'x',
        onChange,
        editing: {
          value: '',
          type: 'text',
          onChange,
          onCommit: onChange,
          onCancel: onChange,
        },
      }),
    ).toBeUndefined();
  });
});

describe('fieldRows', () => {
  it('names each row as its chip, and says what a click changes', () => {
    const rows = fieldRows([
      { label: 'Lead', value: 'Ana', onChange: () => undefined },
      { label: 'Story points', value: '3' },
    ]);
    expect(rows.map((row) => [row.testId, row.title])).toEqual([
      ['issue-assignee', 'Change lead'],
      ['issue-story-points', undefined],
    ]);
  });
});

describe('fieldChanges', () => {
  it('is one rule for the rail and the chips: off-screen fields and empty choices change nothing', () => {
    const data = details({
      epicChoices: [{ key: 'NW-5', summary: 'Payments' }],
      canSprint: true,
    });
    expect(fieldChanges(data, undefined)).toMatchObject({
      status: true,
      assignee: true,
      priority: true,
      epic: true,
      sprint: true,
    });
    const off = fieldChanges(data, ['priority', 'epic']);
    expect(off).toMatchObject({ priority: false, epic: false, sprint: true });
    // The rail offers the same: the priority row opens nothing.
    const rows = issueFieldViews(data, {
      ...actions(),
      offScreen: ['priority', 'epic'],
    });
    expect(field(rows, 'Priority')?.onChange).toBeUndefined();
    expect(field(rows, 'Sprint')?.onChange).toBeDefined();
    expect(fieldChanges(details(), undefined)).toMatchObject({
      epic: false,
      sprint: false,
    });
  });
});
