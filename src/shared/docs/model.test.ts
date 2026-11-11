import { describe, expect, it } from 'vitest';
import type { Attachment, IssueWebLink } from '../data/models';
import {
  allDocs,
  docAddressKind,
  docHost,
  normalizeDocUrl,
  resolveDocs,
  type DocsInput,
} from './model';

const link = (
  source: IssueWebLink['source'],
  url: string,
  title = '',
): IssueWebLink => ({
  id: `${source}:${url}`,
  url,
  title,
  host: new URL(url).hostname,
  source,
});

const attachment = (
  id: string,
  filename: string,
  mimeType: string,
): Attachment => ({
  id,
  filename,
  mimeType,
  size: 10,
  createdAt: 0,
});

const input = (over: Partial<DocsInput> = {}): DocsInput => ({
  issue: { key: 'NW-112', projectKey: 'NW', epicKey: 'NW-100', isEpic: false },
  links: [],
  attachments: [],
  epicLinks: [],
  projectDocs: [],
  snapshots: [],
  ...over,
});

describe('normalizeDocUrl', () => {
  it('keeps one address per doc: fragment dropped, host lower case, scheme added', () => {
    expect(normalizeDocUrl('https://Docs.Example.com/spec#rollout')).toBe(
      'https://docs.example.com/spec',
    );
    expect(normalizeDocUrl('docs.example.com/spec')).toBe(
      'https://docs.example.com/spec',
    );
    expect(normalizeDocUrl('/Users/ana/notes/spec v2.md')).toBe(
      'file:///Users/ana/notes/spec%20v2.md',
    );
    expect(normalizeDocUrl('jira-attachment:10042')).toBe(
      'jira-attachment:10042',
    );
  });

  it('refuses what isn’t a doc address: other schemes, credentials, nothing', () => {
    expect(normalizeDocUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeDocUrl('https://user:secret@docs.example.com/')).toBeNull();
    expect(normalizeDocUrl('   ')).toBeNull();
  });
});

describe('docAddressKind', () => {
  it('reads web pages, text files and attachments; not PDFs or Word files', () => {
    expect(docAddressKind('https://docs.example.com/spec')).toBe('web');
    expect(docAddressKind('file:///notes/spec.md')).toBe('file');
    expect(docAddressKind('file:///notes/spec.key')).toBe('unsupported');
    expect(docAddressKind('https://docs.example.com/spec.pdf')).toBe(
      'unsupported',
    );
    expect(docAddressKind('jira-attachment:7')).toBe('attachment');
    expect(docHost('https://www.notion.so/x')).toBe('notion.so');
  });
});

describe('resolveDocs', () => {
  it('sees its own docs, then its epic’s, then its project’s', () => {
    const docs = resolveDocs(
      input({
        links: [link('jira', 'https://docs.example.com/csv', 'CSV format')],
        epicLinks: [link('local', 'https://docs.example.com/spec', 'Spec')],
        projectDocs: [
          {
            id: 'p1',
            project: 'NW',
            url: 'https://docs.example.com/handbook',
            title: 'Handbook',
            createdAt: 0,
          },
          {
            id: 'p2',
            project: 'OTHER',
            url: 'https://docs.example.com/other',
            title: 'Other',
            createdAt: 0,
          },
        ],
      }),
    );
    expect(docs.attached.map((one) => [one.title, one.scope])).toEqual([
      ['CSV format', { kind: 'issue', key: 'NW-112' }],
    ]);
    expect(
      docs.inherited.map((one) => [one.title, one.scope, one.origin]),
    ).toEqual([
      ['Spec', { kind: 'epic', key: 'NW-100' }, 'local'],
      ['Handbook', { kind: 'project', key: 'NW' }, 'project'],
    ]);
  });

  it('shows a doc listed at several levels once, at the nearest', () => {
    const url = 'https://docs.example.com/spec';
    const docs = resolveDocs(
      input({
        links: [link('local', `${url}#goals`)],
        epicLinks: [link('jira', url)],
        projectDocs: [
          { id: 'p', project: 'NW', url, title: 'Spec', createdAt: 0 },
        ],
      }),
    );
    expect(allDocs(docs).map((one) => one.scope.kind)).toEqual(['issue']);
  });

  it('reads Markdown and text attachments as docs, not images', () => {
    const docs = resolveDocs(
      input({
        attachments: [
          attachment('1', 'runbook.md', 'application/octet-stream'),
          attachment('2', 'notes.txt', 'text/plain'),
          attachment('3', 'screen.png', 'image/png'),
        ],
      }),
    );
    expect(docs.attached.map((one) => [one.url, one.origin])).toEqual([
      ['jira-attachment:1', 'attachment'],
      ['jira-attachment:2', 'attachment'],
    ]);
  });

  it('offers links found in the text that aren’t docs yet', () => {
    const docs = resolveDocs(
      input({
        links: [
          link('text', 'https://docs.example.com/found'),
          link('text', 'https://docs.example.com/csv'),
          link('jira', 'https://docs.example.com/csv'),
        ],
      }),
    );
    expect(docs.found.map((one) => one.url)).toEqual([
      'https://docs.example.com/found',
    ]);
  });

  it('gives an epic’s own docs the epic scope, and inherits no epic', () => {
    const docs = resolveDocs(
      input({
        issue: { key: 'NW-100', projectKey: 'NW', isEpic: true },
        links: [link('jira', 'https://docs.example.com/spec')],
      }),
    );
    expect(docs.attached[0].scope).toEqual({ kind: 'epic', key: 'NW-100' });
  });

  it('carries each doc’s last fetch', () => {
    const url = 'https://docs.example.com/csv';
    const snapshot = {
      url,
      status: 'ok' as const,
      triedAt: 5,
      error: null,
      title: 'CSV',
      fetchedAt: 5,
      versions: 2,
    };
    const docs = resolveDocs(
      input({ links: [link('jira', url)], snapshots: [snapshot] }),
    );
    expect(docs.attached[0].snapshot).toEqual(snapshot);
  });
});
