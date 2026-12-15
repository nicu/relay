import { describe, expect, it } from 'vitest';
import { MockAttachment } from '../../../test/mocks/models.mock';
import {
  attachmentAction,
  attachmentRef,
  attachmentTile,
  issueLabelsView,
  issueThreadTabs,
  issueUnavailable,
  pinTool,
  richFieldRow,
  shownThreadTab,
  viewable,
} from '../issuePanel';
import { richImageOf } from '../richImages';

const image = MockAttachment({
  id: 'img',
  filename: 'shot.png',
  mimeType: 'image/png',
  size: 2048,
});
const video = MockAttachment({
  id: 'vid',
  filename: 'demo.mp4',
  mimeType: 'video/mp4',
  size: 2048,
});
const pdf = MockAttachment({
  id: 'doc',
  filename: 'spec.pdf',
  mimeType: 'application/pdf',
});

describe('issueThreadTabs', () => {
  const counts = {
    hasDetails: true,
    fetched: true,
    comments: 2,
    activity: 3,
    activityNew: true,
    worklogs: 1,
  };

  it('offers nothing without details', () => {
    expect(issueThreadTabs({ ...counts, hasDetails: false })).toEqual([]);
  });

  it('counts comments and worklogs once fetched, marks new activity', () => {
    expect(issueThreadTabs(counts)).toMatchObject([
      { value: 'comments', count: 2 },
      { value: 'activity', count: 3, dot: true },
      { value: 'worklogs', count: 1 },
    ]);
  });

  it('offers no Worklogs tab once read with none logged', () => {
    const tabs = issueThreadTabs({ ...counts, worklogs: 0 });
    expect(tabs.map((tab) => tab.value)).toEqual(['comments', 'activity']);
  });

  it('shows no count before the fetch, but for Activity', () => {
    const [comments, activity, worklogs] = issueThreadTabs({
      ...counts,
      fetched: false,
    });
    expect(comments.count).toBeUndefined();
    expect(activity.count).toBe(3);
    expect(worklogs.count).toBeUndefined();
  });
});

describe('shownThreadTab', () => {
  it('keeps the tab chosen while it is offered', () => {
    const tabs = [{ value: 'activity' as const, label: 'Activity' }];
    expect(shownThreadTab(tabs, 'activity')).toBe('activity');
  });

  it('falls back to the first tab, else Comments', () => {
    const tabs = [{ value: 'activity' as const, label: 'Activity' }];
    expect(shownThreadTab(tabs, 'worklogs')).toBe('activity');
    expect(shownThreadTab([], 'worklogs')).toBe('comments');
  });
});

describe('attachments', () => {
  it('says what a click does', () => {
    expect(attachmentAction(image)).toBe('View');
    expect(attachmentAction(video)).toBe('Play');
    expect(attachmentAction(pdf)).toBe('Open in Jira');
  });

  it('says a file added here is not in Jira yet', () => {
    const local = MockAttachment({
      id: 'local:00000000-0000-0000-0000-000000000000',
      mimeType: 'application/pdf',
    });
    expect(attachmentAction(local)).toBe('Not in Jira yet');
  });

  it('sends only images and videos to the viewer', () => {
    expect(viewable(image)).toBe(true);
    expect(viewable(pdf)).toBe(false);
  });

  it('gives a viewable file a thumbnail, and a video its badge', () => {
    const now = image.createdAt + 1000;
    expect(attachmentTile(image, now)).toMatchObject({
      id: 'img',
      name: 'shot.png',
      video: false,
      action: 'View',
    });
    expect(attachmentTile(image, now).thumbnail).toBeTruthy();
    expect(attachmentTile(video, now).video).toBe(true);
    expect(attachmentTile(pdf, now).thumbnail).toBeUndefined();
  });

  it('draws a file the text embeds by what it is', () => {
    const files = [image, video, pdf];
    expect(attachmentRef(files, 'shot.png', true).view).toMatchObject({
      kind: 'image',
      block: true,
    });
    expect(attachmentRef(files, 'demo.mp4', false).view.kind).toBe('video');
    expect(attachmentRef(files, 'spec.pdf', false).view.kind).toBe('file');
  });

  it('draws an image too large for the viewer in the editor, as a file in reading', () => {
    const big = MockAttachment({
      filename: 'big.png',
      mimeType: 'image/png',
      size: 26 * 1024 * 1024,
    });
    const media = {
      type: 'mediaSingle',
      content: [{ type: 'media', attrs: { id: '10001', alt: 'big.png' } }],
    };
    expect(richImageOf([big])(media)).toBeTruthy();
    expect(attachmentRef([big], 'big.png', true).view.kind).toBe('file');
  });

  it('names a file it no longer has', () => {
    expect(attachmentRef([], 'gone.png', false)).toEqual({
      view: { kind: 'missing', name: 'gone.png' },
    });
  });
});

describe('issueLabelsView', () => {
  const status = { kind: 'todo' as const, name: 'To Do' };
  const ana = { id: 'a', name: 'Ana', isMe: false };
  const run = () => undefined;

  it('titles a chip by whether it can change', () => {
    expect(issueLabelsView({ status }).status.title).toBe('Status');
    expect(issueLabelsView({ status, onStatus: run }).status.title).toBe(
      'Change status',
    );
  });

  it('keeps what previews the epic on its chip', () => {
    const onPreview = () => undefined;
    const epic = { name: 'Supplier portal', tone: 1 as const, onPreview };
    expect(issueLabelsView({ status, epic }).epic).toMatchObject({
      name: 'Supplier portal',
      onPreview,
    });
  });

  it('says You on your own chip, naming you in the tooltip', () => {
    const me = { ...ana, isMe: true };
    expect(issueLabelsView({ status, assignee: me }).assignee).toMatchObject({
      name: 'You',
      title: 'Assignee: Ana',
    });
  });

  it('uses the role an epic calls it', () => {
    const view = issueLabelsView({
      status,
      assignee: ana,
      assigneeRole: 'Lead',
      onAssignee: run,
    });
    expect(view.assignee?.title).toBe('Change lead');
  });

  it('offers Unassigned only where it can change', () => {
    expect(issueLabelsView({ status }).assignee).toBeUndefined();
    expect(issueLabelsView({ status, onAssignee: run }).assignee).toMatchObject(
      { name: 'Unassigned', title: 'Change assignee' },
    );
  });

  it('names the first blocker and counts the rest', () => {
    const view = issueLabelsView({
      status,
      blockers: [
        { key: 'A-1', summary: 'One' },
        { key: 'A-2', summary: '' },
      ],
    });
    expect(view.blockedBy).toMatchObject({
      text: 'Blocked by A-1 +1',
      title: 'Blocked by A-1 One, A-2',
    });
  });

  it('leaves out what has no value', () => {
    expect(issueLabelsView({ status, blockers: [] })).toMatchObject({
      priority: undefined,
      epic: undefined,
      sprint: undefined,
      blockedBy: undefined,
      fixVersions: [],
    });
  });
});

describe('richFieldRow', () => {
  const base = {
    text: 'Some text',
    preview: 'Some…',
    expanded: false,
    editable: true,
    editing: false,
    suggestion: false,
    error: false,
  };

  it('folds a field with text, showing its first words', () => {
    expect(richFieldRow(base)).toMatchObject({
      heading: 'fold',
      detail: 'Some…',
      showsText: false,
      hasBody: false,
      canEdit: true,
    });
  });

  it('drops the words once unfolded or edited', () => {
    expect(richFieldRow({ ...base, expanded: true }).detail).toBeUndefined();
    expect(richFieldRow({ ...base, editing: true }).detail).toBeUndefined();
  });

  it('offers Add on an empty field that can be edited, else its name', () => {
    const empty = { ...base, text: '  ' };
    expect(richFieldRow(empty)).toMatchObject({
      heading: 'add',
      canEdit: false,
    });
    expect(richFieldRow({ ...empty, editable: false }).heading).toBe('name');
  });

  it('has a body for an error or a suggestion, even folded', () => {
    expect(richFieldRow({ ...base, error: true }).hasBody).toBe(true);
    expect(richFieldRow({ ...base, suggestion: true }).hasBody).toBe(true);
  });

  it('hides Edit while editing', () => {
    expect(richFieldRow({ ...base, editing: true }).canEdit).toBe(false);
  });
});

describe('pinTool', () => {
  it('offers the opposite of what it is', () => {
    expect(pinTool(true)).toEqual({
      icon: 'star-filled',
      tone: 'pin',
      label: 'Unpin',
    });
    expect(pinTool(false)).toEqual({ icon: 'star', label: 'Pin' });
  });
});

describe('issueUnavailable', () => {
  it('gives Jira’s reason', () => {
    expect(issueUnavailable('A-1', 'Nope')).toEqual({
      title: 'Couldn’t load A-1',
      detail: 'Nope',
      tone: 'error',
    });
  });

  it('else says it comes once online', () => {
    expect(issueUnavailable('A-1').title).toBe('A-1 isn’t here yet');
  });
});
