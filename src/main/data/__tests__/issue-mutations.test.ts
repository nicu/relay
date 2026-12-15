// @vitest-environment node
// Issue mutations through the real outbox: what each queues, what it refuses,
// and what undo does while the change waits and once Jira has it.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IssueStatus } from '../../../shared/data/models';
import type { FieldEdit } from '../../../shared/data/mutations';
import type { AdfDoc } from '../../../shared/rich-text';
import { createIssueLinkRepository } from '../../db/issue-links';
import { createOutboxRepository } from '../../db/outbox';
import { createPendingFiles, type HeldFile } from '../../sync/pending-files';
import {
  ANA,
  DOING,
  DONE,
  ME,
  T0,
  TODO,
  outboxHarness,
  refused,
} from '../../sync/__tests__/outbox-harness';
import { createIssueMutations } from '../issue-mutations';
import type { IssueWriteContext } from '../issue-writes/context';
import type { MutationImpl } from '../mutations';
import { UndoStack } from '../undo';
import { createWorklogMutations } from '../worklog-mutations';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const doc = (words: string): AdfDoc =>
  ({
    type: 'doc',
    version: 1,
    content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }],
  }) as AdfDoc;

const showing = (id: string) =>
  ({
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'mediaSingle',
        content: [{ type: 'media', attrs: { id, alt: 'a.png' } }],
      },
    ],
  }) as unknown as AdfDoc;

const FILE_ID = 'local:00000000-0000-4000-8000-000000000001';

function setup({
  online = false,
  files,
}: { online?: boolean; files?: IssueWriteContext['files'] } = {}) {
  const h = outboxHarness();
  h.world.online = online;
  const issueLinks = createIssueLinkRepository(h.db);
  const held = new Map<string, HeldFile>();
  const saved = new Map<string, Uint8Array>();
  const undoCopies = new Map<string, Uint8Array>();
  let ids = 0;
  const m = createIssueMutations({
    issues: h.issues,
    issueLinks,
    outbox: h.outbox,
    me: () => ME,
    person: (id) => (id === ANA.id ? ANA : null),
    statusOf: (_key, id) =>
      [TODO, DOING, DONE].find((status) => status.id === id) ?? null,
    firstStatus: (): IssueStatus => TODO,
    priorities: () => [{ id: '1', name: 'High' }],
    linkTypes: () => [],
    pointsField: () => 'customfield_10',
    sprintField: () => 'customfield_11',
    sprints: () => [{ sprintId: 4, name: 'Sprint 4', state: 'active' }],
    startDateField: () => 'customfield_12',
    versions: () => [{ versionId: '2', name: '2.0' }],
    defaultAssignee: (projectKey) => (projectKey === 'NW' ? ANA : null),
    issueDetails: h.issueDetails,
    files: files ?? {
      save: (id, bytes) => void saved.set(id, bytes),
      hold: (id, bytes, file) => {
        saved.set(id, bytes);
        held.set(id, file);
      },
      take: (id) => {
        const file = held.get(id) ?? null;
        held.delete(id);
        return file;
      },
      release: (id, file) => void held.set(id, file),
      keepForUndo: (id, bytes) => void undoCopies.set(id, bytes),
      restoreFromUndo: (id) => {
        const bytes = undoCopies.get(id);
        if (!bytes) throw new Error('No undo copy.');
        saved.set(id, bytes);
      },
      forgetUndo: (id) => void undoCopies.delete(id),
    },
    now: () => h.world.time,
    newId: () => `id${(ids += 1)}`,
  });
  const undoStep = <P>(mutation: MutationImpl<P>, params: P) => {
    const plan = mutation.undoable?.(params);
    if (!plan) throw new Error('Nothing to undo.');
    const revert = plan.capture();
    plan.apply();
    return { plan, revert };
  };
  return { ...h, m, issueLinks, held, saved, undoCopies, undoStep };
}

const storedComment = (h: ReturnType<typeof setup>, id = '9') =>
  h.issueDetails.putComment({
    id,
    issue_key: 'NW-1',
    author_id: ME.id,
    author_name: ME.name,
    author_avatar: null,
    body_md: 'Before',
    body_adf: JSON.stringify(doc('Before')),
    created_at: 1,
    updated_at: 1,
  });

describe('seen', () => {
  it('records the opening, and keeps a looked-up issue stored', () => {
    const h = setup();
    h.seed('NW-1');
    h.issues.addAt('searched', h.issues.row('NW-1')!, 1);
    h.m.issueMarkSeen.run({ key: 'NW-1' });
    expect(h.ops()).toEqual([]);
    expect(h.db.prepare('SELECT seen_at AS at FROM issue_seen').all()).toEqual([
      { at: T0 },
    ]);
    expect(
      h.db.prepare("SELECT at FROM issue_lists WHERE list = 'searched'").all(),
    ).toEqual([{ at: T0 }]);
  });
});

describe('links added in the app', () => {
  it('stores one, with a title from its address, for the upper-cased key', () => {
    const h = setup();
    h.m.issueLinkAdd.run({ key: ' nw-1 ', url: 'https://a.dev/x' });
    expect(h.issueLinks.list('NW-1')).toMatchObject([
      { id: 'id1', issue_key: 'NW-1', url: 'https://a.dev/x', created_at: T0 },
    ]);
  });

  it('refuses what isn’t a web address, and cuts a long title', () => {
    const h = setup();
    expect(() =>
      h.m.issueLinkAdd.run({ key: 'NW-1', url: 'ftp://a.dev' }),
    ).toThrow('A link must be an http or https address.');
    h.m.issueLinkAdd.run({
      key: 'NW-1',
      url: 'https://a.dev',
      title: 'x'.repeat(300),
    });
    expect(h.issueLinks.list('NW-1')[0].title).toHaveLength(200);
  });

  it('undo takes it away, redo puts back the same', () => {
    const h = setup();
    const { plan, revert } = h.undoStep(h.m.issueLinkAdd, {
      key: 'NW-1',
      url: 'https://a.dev',
    });
    expect(plan.label).toBe('Add link to NW-1');
    expect(plan.done).toBe('Added link to NW-1');
    expect(h.issueLinks.get('id1')).not.toBeNull();
    revert();
    expect(h.issueLinks.get('id1')).toBeNull();
    plan.apply();
    expect(h.issueLinks.get('id1')).not.toBeNull();
  });

  it('removes as listed or bare, on its own issue only', () => {
    const h = setup();
    h.m.issueLinkAdd.run({ key: 'NW-1', url: 'https://a.dev' });
    h.m.issueLinkRemove.run({ key: 'NW-2', id: 'local:id1' });
    expect(h.issueLinks.get('id1')).not.toBeNull();
    expect(
      h.m.issueLinkRemove.undoable?.({ key: 'NW-2', id: 'id1' }),
    ).toBeNull();
    const { plan, revert } = h.undoStep(h.m.issueLinkRemove, {
      key: 'NW-1',
      id: 'local:id1',
    });
    expect(plan.label).toBe('Remove link from NW-1');
    expect(h.issueLinks.get('id1')).toBeNull();
    revert();
    expect(h.issueLinks.get('id1')).not.toBeNull();
  });
});

describe('comments', () => {
  it('queues rich text from Markdown, by the user', () => {
    const h = setup();
    h.seed('NW-1');
    h.m.issueCommentAdd.run({ key: 'nw-1', body: '  Hello  ' });
    expect(h.ops()).toMatchObject([
      {
        issueKey: 'NW-1',
        kind: 'comment.add',
        target: 'local:id1',
        base: null,
        origin: 'app',
        payload: { body: 'Hello', adf: { type: 'doc' }, author: ME },
      },
    ]);
  });

  it('takes ADF as it is', () => {
    const h = setup();
    h.seed('NW-1');
    h.m.issueCommentAdd.run({ key: 'NW-1', body: doc('Rich') });
    expect(h.ops()[0].payload).toMatchObject({
      body: 'Rich',
      adf: doc('Rich'),
    });
  });

  it('refuses one with nothing in it', () => {
    const h = setup();
    expect(() => h.m.issueCommentAdd.run({ key: 'NW-1', body: '  ' })).toThrow(
      'A comment needs some text.',
    );
  });

  it('undo drops it while it waits, and redo posts the same', () => {
    const h = setup();
    h.seed('NW-1');
    const { plan, revert } = h.undoStep(h.m.issueCommentAdd, {
      key: 'NW-1',
      body: 'Hi',
    });
    expect(plan.label).toBe('Comment on NW-1');
    expect(plan.done).toBe('Commented on NW-1');
    revert();
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.commentRow('local:id1')).toBeNull();
    plan.apply();
    expect(h.ops()).toMatchObject([{ target: 'local:id1' }]);
  });

  it('undo deletes it from Jira once it’s there', async () => {
    const h = setup({ online: true });
    h.seed('NW-1');
    const { revert } = h.undoStep(h.m.issueCommentAdd, {
      key: 'NW-1',
      body: 'Hi',
    });
    await h.flush();
    revert();
    await h.flush();
    expect(h.jira.issueComments.deleteComment).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      id: '101',
    });
    expect(h.issueDetails.commentRow('101')).toBeNull();
  });

  it('undo during the push follows Jira’s id', async () => {
    const h = setup({ online: true });
    h.seed('NW-1');
    let undo = () => undefined as void;
    h.jira.issueComments.addComment.mockImplementationOnce(async () => {
      undo();
      return { id: '55', created: new Date(T0).toISOString() } as never;
    });
    undo = h.undoStep(h.m.issueCommentAdd, { key: 'NW-1', body: 'Hi' }).revert;
    await h.flush();
    expect(h.jira.issueComments.deleteComment).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      id: '55',
    });
    expect(h.ops()).toEqual([]);
  });

  it('an edit needs a stored comment on that issue', () => {
    const h = setup();
    h.seed('NW-1');
    storedComment(h);
    expect(() =>
      h.m.issueCommentEdit.run({ key: 'NW-2', id: '9', body: 'x' }),
    ).toThrow('That comment isn’t stored.');
  });

  it('an edit that changes nothing is nothing to undo', () => {
    const h = setup();
    h.seed('NW-1');
    storedComment(h);
    expect(
      h.m.issueCommentEdit.undoable?.({ key: 'NW-1', id: '9', body: 'Before' }),
    ).toBeNull();
  });

  it('undoing an edit while it waits drops it', () => {
    const h = setup();
    h.seed('NW-1');
    storedComment(h);
    const { plan, revert } = h.undoStep(h.m.issueCommentEdit, {
      key: 'NW-1',
      id: '9',
      body: 'After',
    });
    expect(plan.label).toBe('Edit comment on NW-1');
    expect(h.ops()).toMatchObject([
      { kind: 'comment.edit', payload: { body: 'After' } },
    ]);
    revert();
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.commentRow('9')?.body_md).toBe('Before');
  });

  it('undoing a pushed edit sends the old text back', async () => {
    const h = setup({ online: true });
    h.seed('NW-1');
    storedComment(h);
    const { revert } = h.undoStep(h.m.issueCommentEdit, {
      key: 'NW-1',
      id: '9',
      body: 'After',
    });
    await h.flush();
    revert();
    await h.flush();
    expect(h.jira.issueComments.updateComment).toHaveBeenLastCalledWith({
      issueIdOrKey: 'NW-1',
      id: '9',
      body: { body: doc('Before') },
    });
  });

  it('undoing a delete while it waits brings it back', () => {
    const h = setup();
    h.seed('NW-1');
    storedComment(h);
    const { plan, revert } = h.undoStep(h.m.issueCommentDelete, {
      key: 'NW-1',
      id: '9',
    });
    expect(plan.done).toBe('Deleted comment on NW-1');
    revert();
    expect(h.ops()).toEqual([]);
    expect(h.issueDetails.commentRow('9')?.body_md).toBe('Before');
  });

  it("a delete named by the id it had before posting deletes Jira's", () => {
    const h = setup();
    h.seed('NW-1');
    storedComment(h);
    createOutboxRepository(h.db).mapId('local:1', '9');
    h.m.issueCommentDelete.run({ key: 'NW-1', id: 'local:1' });
    expect(h.ops()).toMatchObject([{ kind: 'comment.delete', target: '9' }]);
  });

  it('undoing a pushed delete posts the same text again, as a new one', async () => {
    const h = setup({ online: true });
    h.seed('NW-1');
    storedComment(h);
    const { revert } = h.undoStep(h.m.issueCommentDelete, {
      key: 'NW-1',
      id: '9',
    });
    await h.flush();
    h.world.online = false;
    revert();
    expect(h.ops()).toMatchObject([
      {
        kind: 'comment.add',
        target: 'local:id1',
        payload: { body: 'Before', adf: doc('Before'), author: ME },
      },
    ]);
  });
});

describe('files', () => {
  const add = (id = FILE_ID) => ({
    key: 'nw-1',
    id,
    name: ' a/b\\c.png ',
    type: '',
    data: new Uint8Array([1, 2, 3]),
  });

  it('saves it and queues it, its name safe and its type known', () => {
    const h = setup();
    h.seed('NW-1');
    h.m.issueAttachmentAdd.run(add());
    expect(h.saved.has(FILE_ID)).toBe(true);
    expect(h.ops()).toMatchObject([
      {
        issueKey: 'NW-1',
        kind: 'attachment.add',
        target: FILE_ID,
        payload: {
          name: 'a_b_c.png',
          type: 'application/octet-stream',
          size: 3,
          author: ME,
        },
      },
    ]);
  });

  it('refuses a bad id, an empty file and a huge one', () => {
    const h = setup();
    expect(() => h.m.issueAttachmentAdd.run(add('nope'))).toThrow(
      'Not a local file id.',
    );
    expect(() =>
      h.m.issueAttachmentAdd.run({ ...add(), data: new Uint8Array() }),
    ).toThrow('The file is empty.');
    expect(() =>
      h.m.issueAttachmentAdd.run({
        ...add(),
        data: new Uint8Array(100 * 1024 * 1024 + 1),
      }),
    ).toThrow('Files up to 100 MB can be attached here.');
  });

  it('holding one queues nothing', () => {
    const h = setup();
    h.m.issueAttachmentHold.run(add());
    expect(h.ops()).toEqual([]);
    expect(h.held.get(FILE_ID)).toEqual({
      issueKey: 'NW-1',
      name: 'a_b_c.png',
      type: 'application/octet-stream',
      size: 3,
    });
  });

  it('undoing an add drops it while it waits, removes it once in Jira', async () => {
    const h = setup();
    h.seed('NW-1');
    const queued = h.undoStep(h.m.issueAttachmentAdd, add());
    expect(queued.plan.label).toBe('Attach a_b_c.png to NW-1');
    queued.revert();
    expect(h.ops()).toEqual([]);

    h.world.online = true;
    h.files.bytes.set(FILE_ID, new Uint8Array([1, 2, 3]));
    queued.plan.apply();
    await h.flush();
    queued.revert();
    await h.flush();
    expect(h.jira.issueAttachments.removeAttachment).toHaveBeenCalledWith({
      id: '101',
    });
  });

  it('keeps a redo’s bytes on disk, not in the undo stack, until the step leaves it', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'relay-undo-files-'));
    try {
      const files = createPendingFiles(dir);
      const h = setup({ files });
      h.seed('NW-1');
      const stack = new UndoStack(2);
      const other = 'local:00000000-0000-4000-8000-000000000002';
      const copyOf = (id: string) => path.join(dir, 'undo', id.slice(6));
      const pending = (id: string) => files.pathOf(id) ?? '';
      const attach = (id: string) => {
        const { plan, revert } = h.undoStep(h.m.issueAttachmentAdd, add(id));
        stack.push(plan, revert);
      };

      attach(FILE_ID);
      expect(readFileSync(copyOf(FILE_ID))).toEqual(Buffer.from([1, 2, 3]));

      // Undone, and uploaded meanwhile (its pending copy went): redo puts
      // the bytes back from the undo copy.
      const undone = stack.takeUndo();
      undone?.revert();
      if (undone) stack.pushUndone(undone);
      rmSync(pending(FILE_ID));
      const redo = stack.takeRedo();
      redo?.plan.capture();
      redo?.plan.apply();
      if (redo) stack.pushRedone(redo);
      expect(readFileSync(pending(FILE_ID))).toEqual(Buffer.from([1, 2, 3]));

      // Undone, then a new step clears the redo side: the copy goes.
      const again = stack.takeUndo();
      again?.revert();
      if (again) stack.pushUndone(again);
      attach(other);
      expect(() => readFileSync(copyOf(FILE_ID))).toThrow();

      // Off the bottom of the stack: its copy goes too.
      attach('local:00000000-0000-4000-8000-000000000003');
      attach('local:00000000-0000-4000-8000-000000000004');
      expect(() => readFileSync(copyOf(other))).toThrow();

      // At launch nothing is left of the steps.
      files.sweepUndo();
      expect(() =>
        readFileSync(copyOf('local:00000000-0000-4000-8000-000000000004')),
      ).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('redoing an add Jira had writes the file back to upload again', () => {
    const h = setup();
    h.seed('NW-1');
    const { plan, revert } = h.undoStep(h.m.issueAttachmentAdd, add());
    revert();
    // Uploaded, its pending copy went (`settle`).
    h.saved.delete(FILE_ID);
    plan.apply();
    expect(h.saved.get(FILE_ID)).toEqual(new Uint8Array([1, 2, 3]));
    expect(h.ops()).toMatchObject([
      { kind: 'attachment.add', target: FILE_ID },
    ]);
  });

  it('removing one not uploaded keeps it held, and undo attaches it again', () => {
    const h = setup();
    h.seed('NW-1');
    h.m.issueAttachmentAdd.run(add());
    const { plan, revert } = h.undoStep(h.m.issueAttachmentRemove, {
      key: 'NW-1',
      id: FILE_ID,
    });
    expect(plan.label).toBe('Remove a_b_c.png from NW-1');
    expect(h.ops()).toEqual([]);
    expect(h.held.has(FILE_ID)).toBe(true);
    revert();
    expect(h.ops()).toMatchObject([
      { kind: 'attachment.add', target: FILE_ID },
    ]);
    expect(h.held.has(FILE_ID)).toBe(false);
  });

  it('removing one needs it on that issue', () => {
    const h = setup();
    expect(() =>
      h.m.issueAttachmentRemove.run({ key: 'NW-1', id: '5' }),
    ).toThrow('No such file on NW-1.');
  });

  it("a removal named by the id it had before uploading removes Jira's", () => {
    const h = setup();
    h.seed('NW-1');
    h.issueDetails.putAttachment({
      id: '5',
      issue_key: 'NW-1',
      filename: 'a.png',
      mime_type: 'image/png',
      size: 1,
      author: null,
      created_at: 1,
    });
    createOutboxRepository(h.db).mapId(FILE_ID, '5');
    h.m.issueAttachmentRemove.run({ key: 'NW-1', id: FILE_ID });
    expect(h.ops()).toMatchObject([{ kind: 'attachment.delete', target: '5' }]);
    expect(h.issueDetails.attachmentRow('5')).toBeNull();
  });

  it('undoing a removal from Jira can only cancel it', async () => {
    const h = setup();
    h.seed('NW-1');
    h.issueDetails.putAttachment({
      id: '5',
      issue_key: 'NW-1',
      filename: 'a.png',
      mime_type: 'image/png',
      size: 1,
      author: null,
      created_at: 1,
    });
    const { revert } = h.undoStep(h.m.issueAttachmentRemove, {
      key: 'NW-1',
      id: '5',
    });
    h.world.online = true;
    h.outbox.kick();
    await h.flush();
    revert();
    expect(h.ops()).toEqual([]);
  });

  describe('held in text being saved', () => {
    const hold = (h: ReturnType<typeof setup>) => {
      h.seed('NW-1');
      h.m.issueAttachmentHold.run({ ...add(), key: 'NW-1' });
    };

    it('a comment attaches what it shows, before itself', () => {
      const h = setup();
      hold(h);
      h.m.issueCommentAdd.run({ key: 'NW-1', body: showing(FILE_ID) });
      expect(h.ops().map((op) => op.kind)).toEqual([
        'attachment.add',
        'comment.add',
      ]);
      expect(h.ops()[0].payload).toMatchObject({
        name: 'a_b_c.png',
        author: ME,
      });
    });

    it('leaves a file taken out of the text', () => {
      const h = setup();
      hold(h);
      h.m.issueCommentAdd.run({ key: 'NW-1', body: 'No file' });
      expect(h.ops().map((op) => op.kind)).toEqual(['comment.add']);
      expect(h.held.has(FILE_ID)).toBe(true);
    });

    it('undo holds it again, and redo attaches it anew', () => {
      const h = setup();
      hold(h);
      const { plan, revert } = h.undoStep(h.m.issueCommentAdd, {
        key: 'NW-1',
        body: showing(FILE_ID),
      });
      revert();
      expect(h.ops()).toEqual([]);
      expect(h.held.has(FILE_ID)).toBe(true);
      plan.apply();
      expect(h.ops()).toHaveLength(2);
    });

    it('undo holds it again before its upload goes, so no sweep takes it', () => {
      const h = setup();
      hold(h);
      h.seedDetails('NW-1', 'Before');
      const { plan, revert } = h.undoStep(h.m.issueSetField, {
        key: 'NW-1',
        field: 'description',
        value: showing(FILE_ID),
      });
      // Dropping an op sweeps (once the outbox is still): the file must be
      // held by then.
      const cancel = h.outbox.cancel.bind(h.outbox);
      let heldWhenDropped: boolean | null = null;
      vi.spyOn(h.outbox, 'cancel').mockImplementation((id) => {
        heldWhenDropped = h.held.has(FILE_ID);
        return cancel(id);
      });
      revert();
      expect(heldWhenDropped).toBe(true);
      expect(h.held.has(FILE_ID)).toBe(true);
      plan.apply();
      expect(h.ops().map((op) => op.kind)).toEqual(['attachment.add', 'field']);
      expect(h.held.has(FILE_ID)).toBe(false);
    });

    it('undo removes what Jira already took', async () => {
      const h = setup({ online: true });
      hold(h);
      h.files.bytes.set(FILE_ID, new Uint8Array([1]));
      const { revert } = h.undoStep(h.m.issueCommentAdd, {
        key: 'NW-1',
        body: showing(FILE_ID),
      });
      await h.flush();
      revert();
      await h.flush();
      expect(h.jira.issueAttachments.removeAttachment).toHaveBeenCalledWith({
        id: '101',
      });
      expect(h.jira.issueComments.deleteComment).toHaveBeenCalled();
    });

    it('a description attaches them; undo goes back to its text', () => {
      const h = setup();
      hold(h);
      h.seedDetails('NW-1', 'Before');
      const { revert } = h.undoStep(h.m.issueSetField, {
        key: 'NW-1',
        field: 'description',
        value: showing(FILE_ID),
      });
      expect(h.ops().map((op) => op.kind)).toEqual(['attachment.add', 'field']);
      revert();
      expect(h.ops()).toEqual([]);
      expect(h.issueDetails.details('NW-1')?.description).toBe('Before');
    });

    it('a comment edit attaches them too', () => {
      const h = setup();
      hold(h);
      storedComment(h);
      h.m.issueCommentEdit.run({
        key: 'NW-1',
        id: '9',
        body: showing(FILE_ID),
      });
      expect(h.ops().map((op) => op.kind)).toEqual([
        'attachment.add',
        'comment.edit',
      ]);
    });
  });
});

describe('new issues', () => {
  const create = (key = 'NEW-0000000A') => ({
    key,
    projectKey: ' nw ',
    type: { id: '1', name: 'Task' },
    summary: '  A   title ',
  });

  it('queues it as the app shows it', () => {
    const h = setup();
    h.seed('NW-9', { summary: 'Epic' });
    h.m.issueCreate.run({
      ...create(),
      description: 'Words',
      assignToMe: true,
      epicKey: ' nw-9 ',
    });
    expect(h.ops()).toMatchObject([
      {
        issueKey: 'NEW-0000000A',
        kind: 'issue.create',
        target: 'NEW-0000000A',
        base: null,
        payload: {
          projectKey: 'NW',
          type: { id: '1', name: 'Task' },
          status: TODO,
          summary: 'A title',
          description: { type: 'doc' },
          assignee: ME,
          reporter: ME,
          epic: { key: 'NW-9', summary: 'Epic' },
        },
      },
    ]);
  });

  it('leaves out what wasn’t given, and names an unknown epic by its key', () => {
    const h = setup();
    h.m.issueCreate.run({ ...create(), epicKey: 'NW-8' });
    expect(h.ops()[0].payload).toMatchObject({
      description: null,
      epic: { key: 'NW-8', summary: 'NW-8' },
    });
    expect(h.ops()[0].payload).not.toHaveProperty('fields');
    h.m.issueCreate.run({ ...create('D-1'), description: null, epicKey: ' ' });
    expect(h.ops()[1].payload).toMatchObject({ description: null, epic: null });
  });

  it('leaves the assignee to Jira unless one is named, showing its default till then', () => {
    const h = setup();
    h.m.issueCreate.run(create());
    expect(h.ops()[0].payload).toMatchObject({
      assignee: ANA,
      assigneeChoice: 'automatic',
    });
    h.m.issueCreate.run({ ...create('NEW-0000000B'), assignee: null });
    expect(h.ops()[1].payload).toMatchObject({
      assignee: null,
      assigneeChoice: 'unassigned',
    });
    h.m.issueCreate.run({ ...create('NEW-0000000C'), assignee: ANA });
    expect(h.ops()[2].payload).toMatchObject({ assignee: ANA });
    expect(h.ops()[2].payload).not.toHaveProperty('assigneeChoice');
  });

  it('sends its priority, labels and release with it', () => {
    const h = setup();
    h.m.issueCreate.run({
      ...create(),
      priorityId: '1',
      labels: [' api ', 'api', 'two words'],
      fixVersionIds: ['2', 'gone'],
    });
    expect(h.ops()[0].payload).toMatchObject({
      fields: {
        priority: { id: '1', name: 'High' },
        labels: ['api', 'two-words'],
        fixVersions: [{ versionId: '2', name: '2.0' }],
      },
    });
  });

  it('cuts a long title, and refuses a bad key or no title', () => {
    const h = setup();
    h.m.issueCreate.run({ ...create(), summary: 'x'.repeat(300) });
    expect((h.ops()[0].payload as { summary: string }).summary).toHaveLength(
      255,
    );
    expect(() => h.m.issueCreate.run(create('NW-1'))).toThrow(
      'Not a new issue key.',
    );
    expect(() => h.m.issueCreate.run({ ...create(), summary: '  ' })).toThrow(
      'A new issue needs a title.',
    );
  });

  it('isn’t undoable', () => {
    expect(setup().m.issueCreate.undoable).toBeUndefined();
  });
});

describe('drafts', () => {
  const draft = (h: ReturnType<typeof setup>, key = 'D-1', summary = 'One') =>
    h.m.issueCreate.run({
      key,
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      summary,
    });

  it('publishes, and says when there’s nothing to', () => {
    const h = setup();
    draft(h);
    h.m.issueDraftPublish.run({ keys: ['D-1'] });
    expect(h.issues.list('drafts')).toEqual([]);
    expect(() => h.m.issueDraftPublish.run({ keys: ['D-1'] })).toThrow(
      'No draft to publish.',
    );
  });

  it('discards; undo puts it back and opens it', () => {
    const h = setup();
    draft(h);
    h.m.issueCommentAdd.run({ key: 'D-1', body: 'Hi' });
    const { plan, revert } = h.undoStep(h.m.issueDraftDiscard, {
      keys: ['D-1', 'NW-1'],
    });
    expect(plan.label).toBe('Discard draft “One”');
    expect(plan.done).toBe('Discarded draft “One”');
    expect(plan.afterUndo).toEqual({
      id: 'issues.open',
      // Shown again without an undo step of its own.
      params: { key: 'D-1', reveal: true },
    });
    expect(h.ops()).toEqual([]);
    revert();
    expect(h.ops()).toHaveLength(2);
  });

  it('takes a new issue with what waits under it; undo brings them back', () => {
    const h = setup();
    h.m.issueCreate.run({
      key: 'NEW-0000000A',
      projectKey: 'NW',
      type: { id: '1', name: 'Task' },
      summary: 'One',
    });
    h.m.issueCommentAdd.run({ key: 'NEW-0000000A', body: 'Hi' });
    const { plan, revert } = h.undoStep(h.m.issueDraftDiscard, {
      keys: ['NEW-0000000A'],
    });
    expect(plan.done).toBe('Discarded new issue “One” and 1 comment');
    expect(h.ops()).toEqual([]);
    revert();
    expect(h.ops().map((op) => op.kind)).toEqual([
      'issue.create',
      'comment.add',
    ]);
  });

  it('names several; none is nothing to undo', () => {
    const h = setup();
    draft(h);
    draft(h, 'D-2', 'Two');
    expect(h.m.issueDraftDiscard.undoable?.({ keys: ['NW-1'] })).toBeNull();
    const { plan } = h.undoStep(h.m.issueDraftDiscard, {
      keys: ['D-1', 'D-2'],
    });
    expect(plan.label).toBe('Discard 2 drafts');
    expect(plan.afterUndo).toBeUndefined();
  });

  it('discards without undo', () => {
    const h = setup();
    draft(h);
    h.m.issueDraftDiscard.run({ keys: ['D-1'] });
    expect(h.issues.row('D-1')).toBeNull();
  });
});

describe('links between issues', () => {
  const linked = {
    id: '7',
    type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
    outwardIssue: { key: 'NW-2' },
  };
  const add = {
    key: 'nw-1',
    otherKey: 'nw-2',
    type: 'blocks',
    side: 'outward' as const,
  };

  it('queues one, its type as the site names it', () => {
    const h = setup();
    h.seed('NW-1');
    h.seed('NW-2', { summary: 'Other' });
    h.m.issueRelationAdd.run(add);
    expect(h.ops()).toMatchObject([
      {
        issueKey: 'NW-1',
        kind: 'relation.add',
        target: 'local:id1',
        base: null,
        payload: {
          type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
          side: 'outward',
          other: {
            key: 'NW-2',
            summary: 'Other',
            status: TODO,
            type: 'Task',
          },
        },
      },
    ]);
  });

  it('refuses itself, an unknown issue or type, and one already there', () => {
    const h = setup();
    h.seed('NW-1', { jira: { issuelinks: [linked] } });
    expect(() =>
      h.m.issueRelationAdd.run({ ...add, otherKey: 'NW-1' }),
    ).toThrow('An issue can’t be linked to itself.');
    expect(() => h.m.issueRelationAdd.run({ ...add, key: 'NW-3' })).toThrow(
      'NW-3 isn’t stored.',
    );
    expect(() => h.m.issueRelationAdd.run({ ...add, type: 'Nope' })).toThrow(
      'No link type “Nope” on this site.',
    );
    expect(() => h.m.issueRelationAdd.run(add)).toThrow(
      'NW-1 is already linked: Blocks NW-2.',
    );
    h.m.issueRelationAdd.run({ ...add, side: 'inward' });
    expect(h.ops()).toHaveLength(1);
  });

  it('treats a type that reads the same both ways as one link', () => {
    const h = setup();
    h.seed('NW-1', {
      jira: {
        issuelinks: [
          {
            type: { name: 'Relates' },
            inwardIssue: { key: 'NW-2' },
          },
        ],
      },
    });
    expect(() => h.m.issueRelationAdd.run({ ...add, type: 'Relates' })).toThrow(
      'already linked',
    );
  });

  it('undo drops one waiting, removes one in Jira', async () => {
    const h = setup();
    h.seed('NW-1');
    h.seed('NW-2');
    const { plan, revert } = h.undoStep(h.m.issueRelationAdd, add);
    expect(plan.label).toBe('Link NW-1: Blocks NW-2');
    expect(plan.done).toBe('Linked NW-1: Blocks NW-2');
    revert();
    expect(h.ops()).toEqual([]);

    h.world.online = true;
    plan.apply();
    await h.flush();
    revert();
    await h.flush();
    expect(h.jira.issueLinks.deleteIssueLink).toHaveBeenCalledWith({
      linkId: '101',
    });
  });

  it('removes one as its issue lists it, with what discard needs', () => {
    const h = setup();
    h.seed('NW-1', { jira: { issuelinks: [linked] } });
    h.seed('NW-2', { summary: 'Other' });
    h.m.issueRelationRemove.run({ key: 'nw-1', otherKey: 'NW-2', id: '7' });
    const payload = {
      type: linked.type,
      side: 'outward',
      other: { key: 'NW-2', summary: 'Other', status: TODO, type: 'Task' },
    };
    expect(h.ops()).toMatchObject([
      {
        issueKey: 'NW-1',
        kind: 'relation.delete',
        target: '7',
        payload,
        base: payload,
      },
    ]);
  });

  it('refuses a link the issue doesn’t list', () => {
    const h = setup();
    h.seed('NW-1');
    expect(() =>
      h.m.issueRelationRemove.run({ key: 'NW-1', otherKey: 'NW-2', id: '7' }),
    ).toThrow('No such link on NW-1.');
  });

  it('undoing a removal cancels it, or links them again once it’s gone', async () => {
    const h = setup();
    h.seed('NW-1', { jira: { issuelinks: [linked] } });
    h.seed('NW-2');
    const params = { key: 'NW-1', otherKey: 'NW-2', id: '7' };
    const { plan, revert } = h.undoStep(h.m.issueRelationRemove, params);
    expect(plan.label).toBe('Remove link from NW-1: Blocks NW-2');
    revert();
    expect(h.ops()).toEqual([]);
    expect(h.fieldsOf('NW-1').issuelinks).toMatchObject([{ id: '7' }]);

    h.world.online = true;
    plan.apply();
    await h.flush();
    h.world.online = false;
    revert();
    expect(h.ops()).toMatchObject([
      { kind: 'relation.add', target: 'local:id1' },
    ]);
  });
});

describe('fields', () => {
  // Values as an untyped caller (MCP, IPC) may send them: main checks each.
  const edit = (
    h: ReturnType<typeof setup>,
    field: FieldEdit['field'],
    value: unknown,
  ) => {
    h.m.issueSetField.run({ key: 'nw-1', field, value } as FieldEdit & {
      key: string;
    });
    return h.ops().at(-1);
  };

  const cases: [string, never, unknown, string, unknown][] = [
    ['title', 'summary', ' A  title ', 'summary', 'A title'],
    ['labels from text', 'labels', 'a, b  a', 'labels', ['a', 'b']],
    ['labels as a list', 'labels', [' a ', ''], 'labels', ['a']],
    ['a due date', 'duedate', '2026-11-01', 'duedate', '2026-11-01'],
    ['no due date', 'duedate', '', 'duedate', null],
    ['a start date', 'startDate', '2026-11-01', 'customfield_12', '2026-11-01'],
    [
      'a person',
      'reporter',
      ANA,
      'reporter',
      { accountId: ANA.id, name: ANA.name },
    ],
    [
      'you, by id',
      'reporter',
      ME.id,
      'reporter',
      { accountId: ME.id, name: ME.name },
    ],
    [
      'someone known',
      'reporter',
      'ana',
      'reporter',
      { accountId: 'ana', name: 'Ana' },
    ],
    [
      'someone unknown',
      'reporter',
      'zed',
      'reporter',
      { accountId: 'zed', name: 'zed' },
    ],
    ['no reporter', 'reporter', null, 'reporter', null],
    [
      'versions',
      'fixVersions',
      ['2', '3', '2'],
      'fixVersions',
      [
        { versionId: '2', name: '2.0' },
        { versionId: '3', name: '3' },
      ],
    ],
    [
      'one version',
      'fixVersions',
      '2',
      'fixVersions',
      [{ versionId: '2', name: '2.0' }],
    ],
    ['no version', 'fixVersions', null, 'fixVersions', []],
    ['a priority', 'priority', '1', 'priority', { id: '1', name: 'High' }],
    ['no priority', 'priority', null, 'priority', null],
    [
      'an epic',
      'epic',
      ' nw-9 ',
      'parent',
      { key: 'NW-9', summary: 'NW-9 summary' },
    ],
    ['no epic', 'epic', '', 'parent', null],
    ['points', 'points', '5', 'customfield_10', 5],
    ['no points', 'points', null, 'customfield_10', null],
    [
      'a sprint',
      'sprint',
      '4',
      'customfield_11',
      { sprintId: 4, name: 'Sprint 4', state: 'active' },
    ],
    [
      'the backlog',
      'sprint',
      null,
      'customfield_11',
      { sprintId: null, name: '' },
    ],
  ] as never;

  it.each(cases)('%s', (_name, field, value, target, payload) => {
    const h = setup();
    h.seed('NW-1');
    h.seed('NW-9');
    expect(edit(h, field, value)).toMatchObject({
      issueKey: 'NW-1',
      kind: 'field',
      target,
      payload,
      origin: 'app',
    });
  });

  it('a description is rich text, whichever it’s given as', () => {
    const h = setup();
    h.seed('NW-1');
    expect(edit(h, 'description', 'Words')?.payload).toMatchObject({
      type: 'doc',
    });
    const other = setup();
    other.seed('NW-1');
    expect(edit(other, 'description', doc('Rich'))?.payload).toEqual(
      doc('Rich'),
    );
    const empty = setup();
    empty.seed('NW-1');
    expect(edit(empty, 'description', null)?.payload).toBeNull();
    const blank = setup();
    blank.seed('NW-1');
    expect(edit(blank, 'description', '  ')?.payload).toBeNull();
  });

  const refusals: [string, string, string, unknown, string][] = [
    ['no title', 'NW-1', 'summary', '  ', 'A title can’t be empty.'],
    ['a bad date', 'NW-1', 'duedate', 'soon', 'A date is a day: YYYY-MM-DD.'],
    [
      'a sprint not open',
      'NW-1',
      'sprint',
      '9',
      'That sprint isn’t open in this project.',
    ],
    [
      'an unknown priority',
      'NW-1',
      'priority',
      '9',
      'That priority isn’t known for this site.',
    ],
    [
      'points that aren’t',
      'NW-1',
      'points',
      'many',
      'Story points are a number, 0 or more.',
    ],
    [
      'negative points',
      'NW-1',
      'points',
      -1,
      'Story points are a number, 0 or more.',
    ],
    ['an issue not stored', 'NW-3', 'summary', 'x', 'NW-3 isn’t stored.'],
    [
      'a field it hasn’t',
      'NW-1',
      'customfield_50',
      'x',
      'NW-1 has no rich-text field customfield_50.',
    ],
    [
      'an epic for a subtask',
      'NW-2',
      'epic',
      'NW-9',
      'NW-2 can’t be put in an epic.',
    ],
    [
      'a sprint for an epic',
      'NW-4',
      'sprint',
      '4',
      'NW-4 can’t be put in a sprint.',
    ],
  ];

  it.each(refusals)('refuses %s', (_name, key, field, value, message) => {
    const h = setup();
    h.seed('NW-1');
    h.seed('NW-2', { parent_key: 'NW-1', parent_summary: 'Parent' });
    h.seed('NW-4', { issue_type: 'Epic' });
    expect(() =>
      h.m.issueSetField.run({
        key,
        field: field as never,
        value: value as never,
      }),
    ).toThrow(message);
  });

  it('says when the site’s fields aren’t known yet', () => {
    const h = setup();
    h.seed('NW-1');
    const unknown = createIssueMutations({
      issues: h.issues,
      issueLinks: h.issueLinks,
      outbox: h.outbox,
      me: () => ME,
      person: () => null,
      statusOf: () => null,
      firstStatus: () => TODO,
      priorities: () => [],
      linkTypes: () => [],
      pointsField: () => null,
      sprintField: () => null,
      sprints: () => [],
      startDateField: () => null,
      versions: () => [],
      issueDetails: h.issueDetails,
      files: {} as never,
    });
    const set = (field: never) =>
      unknown.issueSetField.run({ key: 'NW-1', field, value: null });
    expect(() => set('points' as never)).toThrow(
      'Story points aren’t known for this site yet.',
    );
    expect(() => set('sprint' as never)).toThrow(
      'The sprint field isn’t known for this site yet.',
    );
    expect(() => set('startDate' as never)).toThrow(
      'This site has no Start date field.',
    );
  });

  it('a rich field goes for one on the issue’s screen or read from Jira', () => {
    const h = setup();
    h.seed('NW-1');
    h.seedDetails('NW-1');
    h.issueDetails.setRichField('NW-1', 'customfield_5', {
      md: 'Before',
      adf: doc('Before'),
    });
    expect(edit(h, 'customfield_5', 'After')).toMatchObject({
      target: 'customfield_5',
      payload: { type: 'doc' },
      base: doc('Before'),
    });
    expect(() => edit(h, 'customfield_5', 5)).toThrow(
      'customfield_5 takes rich text or Markdown.',
    );
    expect(edit(h, 'customfield_5', null)).toMatchObject({ payload: null });
  });

  it('keeps what it replaced as the base, from where it’s stored', () => {
    const h = setup();
    h.seed('NW-1', { jira: { summary: 'Before', labels: ['a'] } });
    h.seedDetails('NW-1', 'Old words');
    expect(edit(h, 'summary', 'After')?.base).toBe('Before');
    expect(edit(h, 'labels', 'b')?.base).toEqual(['a']);
    expect(edit(h, 'description', 'New')?.base).toMatchObject({ type: 'doc' });
  });

  it('a change to the same value is nothing to undo', () => {
    const h = setup();
    h.seed('NW-1', { jira: { labels: ['b', 'a'] } });
    expect(
      h.m.issueSetField.undoable?.({
        key: 'NW-1',
        field: 'labels',
        value: ['a', 'b'],
      }),
    ).toBeNull();
  });

  it('undo drops it while it waits; once pushed it sends the old value', async () => {
    const h = setup();
    h.seed('NW-1', { summary: 'Before', jira: { summary: 'Before' } });
    const params = { key: 'NW-1', field: 'summary' as const, value: 'After' };
    const { plan, revert } = h.undoStep(h.m.issueSetField, params);
    expect(plan.label).toBe('Change the title of NW-1');
    expect(plan.done).toBe('Changed the title of NW-1');
    revert();
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.summary).toBe('Before');

    h.world.online = true;
    const pushed = h.undoStep(h.m.issueSetField, params);
    await h.flush();
    h.jira.fields['NW-1'].summary = 'After';
    pushed.revert();
    await h.flush();
    expect(h.jira.issues.editIssue).toHaveBeenLastCalledWith({
      issueIdOrKey: 'NW-1',
      fields: { summary: 'Before' },
    });
  });
});

describe('status', () => {
  it('queues the move with what its screen asked', () => {
    const h = setup();
    h.seed('NW-1');
    const worklog = { startedAt: T0, seconds: 60 };
    h.m.issueTransition.run({
      key: 'nw-1',
      statusId: DOING.id,
      fields: [{ id: 'x', kind: 'text', value: 'y' }] as never,
      worklog,
    });
    expect(h.ops()).toMatchObject([
      {
        issueKey: 'NW-1',
        kind: 'transition',
        target: 'status',
        base: TODO,
        payload: { ...DOING, worklog },
      },
    ]);
  });

  it('leaves empty answers out of the payload', () => {
    const h = setup();
    h.seed('NW-1');
    h.m.issueTransition.run({
      key: 'NW-1',
      statusId: DOING.id,
      fields: [],
      worklog: { startedAt: T0, seconds: 0 },
    });
    expect(h.ops()[0].payload).toEqual(DOING);
  });

  it('refuses an issue not stored, or a status unknown', () => {
    const h = setup();
    h.seed('NW-1');
    expect(() =>
      h.m.issueTransition.run({ key: 'NW-3', statusId: DOING.id }),
    ).toThrow('NW-3 isn’t stored.');
    expect(() =>
      h.m.issueTransition.run({ key: 'NW-1', statusId: '99' }),
    ).toThrow('That status isn’t known for this issue.');
  });

  it('a move to where it is is nothing to undo', () => {
    const h = setup();
    h.seed('NW-1');
    expect(
      h.m.issueTransition.undoable?.({ key: 'NW-1', statusId: TODO.id }),
    ).toBeNull();
  });

  it('undo drops it while it waits, moves it back once pushed', async () => {
    const h = setup();
    h.seed('NW-1');
    const params = { key: 'NW-1', statusId: DOING.id };
    const { plan, revert } = h.undoStep(h.m.issueTransition, params);
    expect(plan.label).toBe('Move NW-1 to Doing');
    expect(plan.done).toBe('Moved NW-1 to Doing');
    revert();
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.status_id).toBe(TODO.id);

    h.world.online = true;
    h.jira.moves['NW-1'] = { from: TODO.id, to: [DOING] };
    const pushed = h.undoStep(h.m.issueTransition, params);
    await h.flush();
    expect(h.jira.issues.doTransition).toHaveBeenCalledTimes(1);
    h.jira.moves['NW-1'] = { from: DOING.id, to: [TODO] };
    pushed.revert();
    await h.flush();
    expect(h.jira.issues.doTransition).toHaveBeenLastCalledWith({
      issueIdOrKey: 'NW-1',
      transition: { id: `t${TODO.id}` },
    });
  });
});

describe('assignee', () => {
  const assigned = (accountId: string | null, person?: { name: string }) => {
    const h = setup();
    h.seed('NW-1');
    h.m.issueAssign.run({ key: 'nw-1', accountId, person });
    return h.ops()[0];
  };

  it('names who it goes to from the start', () => {
    expect(assigned(ME.id).payload).toEqual(ME);
    expect(assigned('x', { name: 'Picked' }).payload).toEqual({
      id: 'x',
      name: 'Picked',
    });
    expect(assigned(ANA.id).payload).toEqual(ANA);
    expect(assigned('zed').payload).toEqual({ id: 'zed', name: 'zed' });
    expect(assigned(null).payload).toBeNull();
  });

  it('keeps who it replaced', () => {
    const h = setup();
    h.seed('NW-1', {
      assignee_id: ANA.id,
      jira: {
        assignee: {
          accountId: ANA.id,
          displayName: ANA.name,
          avatarUrls: { '48x48': 'a.png' },
        },
      },
    });
    h.m.issueAssign.run({ key: 'NW-1', accountId: ME.id });
    expect(h.ops()[0].base).toEqual({ ...ANA, avatarUrl: 'a.png' });
  });

  it('refuses an issue not stored', () => {
    expect(() =>
      setup().m.issueAssign.run({ key: 'NW-3', accountId: null }),
    ).toThrow('NW-3 isn’t stored.');
  });

  it('the same person is nothing to undo', () => {
    const h = setup();
    h.seed('NW-1');
    expect(
      h.m.issueAssign.undoable?.({ key: 'NW-1', accountId: null }),
    ).toBeNull();
  });

  it('words undo by who it went to, and goes back', async () => {
    const h = setup();
    h.seed('NW-1');
    const { plan, revert } = h.undoStep(h.m.issueAssign, {
      key: 'NW-1',
      accountId: ANA.id,
    });
    expect(plan.label).toBe('Assign NW-1 to Ana');
    expect(plan.done).toBe('Assigned NW-1 to Ana');
    revert();
    expect(h.ops()).toEqual([]);

    h.world.online = true;
    h.jira.issues.assignIssue.mockRejectedValueOnce(refused(400, 'No.'));
    const failed = h.undoStep(h.m.issueAssign, {
      key: 'NW-1',
      accountId: ANA.id,
    });
    await h.flush();
    expect(h.ops()).toMatchObject([{ state: 'failed' }]);
    failed.revert();
    expect(h.ops()).toEqual([]);
    expect(h.issues.row('NW-1')?.assignee_id).toBeNull();
  });

  it('words unassigning', () => {
    const h = setup();
    h.seed('NW-1', {
      assignee_id: ANA.id,
      jira: { assignee: { accountId: ANA.id } },
    });
    const plan = h.m.issueAssign.undoable?.({ key: 'NW-1', accountId: null });
    expect(plan?.label).toBe('Unassign NW-1');
    expect(plan?.done).toBe('Unassigned NW-1');
  });
});

describe('worklogs', () => {
  const worklogMutations = (h: ReturnType<typeof setup>) =>
    createWorklogMutations({
      issues: h.issues,
      worklogs: h.worklogs,
      issueDetails: h.issueDetails,
      outbox: h.outbox,
      me: () => ME,
      stepMinutes: () => 15,
      newId: () => 'w1',
    });

  it('undo of a pushed worklog deletes it from Jira, naming Jira’s id', async () => {
    const h = setup({ online: true });
    h.seed('NW-1');
    const { revert } = h.undoStep(worklogMutations(h).worklogAdd, {
      key: 'NW-1',
      startedAt: T0,
      seconds: 3600,
    });
    await h.flush();
    revert();
    await h.flush();
    expect(h.jira.issueWorklogs.deleteWorklog).toHaveBeenCalledWith({
      issueIdOrKey: 'NW-1',
      id: '101',
    });
    expect(h.worklogs.row('101')).toBeNull();
  });

  it('undo of one waiting drops it', () => {
    const h = setup();
    h.seed('NW-1');
    const { revert } = h.undoStep(worklogMutations(h).worklogAdd, {
      key: 'NW-1',
      startedAt: T0,
      seconds: 3600,
    });
    revert();
    expect(h.ops()).toEqual([]);
    expect(h.worklogs.row('local:w1')).toBeNull();
  });

  it('a drag moves or resizes a worklog, keeping its comment; undo puts it back', async () => {
    const h = setup();
    h.seed('NW-1');
    const m = worklogMutations(h);
    h.world.online = true;
    m.worklogAdd.run({
      key: 'NW-1',
      startedAt: T0,
      seconds: 3600,
      comment: 'Pairing',
    });
    await h.flush();
    h.world.online = false;
    const later = T0 + 2 * 3600_000;
    const move = h.undoStep(m.worklogMove, { id: '101', startedAt: later });
    expect(h.worklogs.row('101')).toMatchObject({
      started_at: later,
      seconds: 3600,
      comment: 'Pairing',
    });
    expect(h.ops()).toMatchObject([
      {
        kind: 'worklog.edit',
        payload: { startedAt: later, seconds: 3600, comment: 'Pairing' },
      },
    ]);
    h.undoStep(m.worklogMove, { id: '101', seconds: 5400 });
    expect(h.worklogs.row('101')).toMatchObject({
      started_at: later,
      seconds: 5400,
    });
    move.revert();
    expect(h.worklogs.row('101')).toMatchObject({
      started_at: T0,
      comment: 'Pairing',
    });
  });

  it('undo of a pushed delete logs the same time again', async () => {
    const h = setup();
    h.seed('NW-1');
    const m = worklogMutations(h);
    h.world.online = true;
    m.worklogAdd.run({ key: 'NW-1', startedAt: T0, seconds: 3600 });
    await h.flush();
    const { revert } = h.undoStep(m.worklogDelete, { id: '101' });
    await h.flush();
    h.world.online = false;
    revert();
    expect(h.ops()).toMatchObject([
      { kind: 'worklog.add', payload: { seconds: 3600, startedAt: T0 } },
    ]);
  });
});
