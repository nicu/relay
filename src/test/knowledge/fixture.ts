// A small source log and stand-in extractors for product knowledge's
// tests (docs/plans/product-knowledge.md). The extractors are deliberately
// naive: they exist to exercise the index and its contract; the real ones
// (extractors/) bring their own fixtures.

import { adfText } from '../../shared/adf';
import type {
  Extractors,
  IdentityRef,
  ItemExtractor,
  ItemOf,
  PassageDraft,
  Release,
  ReleaseIndex,
  SourceItem,
} from '../../shared/knowledge/types';

// ── ADF builders ────────────────────────────────────────────────────

const text = (value: string) => ({ type: 'text', text: value });
export const p = (value: string) => ({
  type: 'paragraph',
  content: [text(value)],
});
export const h = (value: string, level = 2) => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});
export const ul = (...items: string[]) => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [p(item)] })),
});
export const doc = (...content: unknown[]) => ({
  type: 'doc',
  version: 1,
  content,
});

// ── Items ───────────────────────────────────────────────────────────

const SOFIA: IdentityRef = {
  kind: 'jira',
  value: 'acc-sofia',
  name: 'Sofia Reyes',
};
const LIAM: IdentityRef = {
  kind: 'jira',
  value: 'acc-liam',
  name: 'Liam Chen',
};
const ANA: IdentityRef = {
  kind: 'git',
  value: 'ana@acme.example',
  name: 'Ana Pop',
};

const day = (iso: string) => Date.parse(`${iso}T09:00:00Z`);

type IssueFields = Partial<ItemOf<'jira.issue'>['content']> &
  Pick<ItemOf<'jira.issue'>['content'], 'key' | 'summary'>;

export function issue(
  fields: IssueFields,
  occurredAt = day('2026-06-01'),
): ItemOf<'jira.issue'> {
  return {
    id: `jira:${fields.key}`,
    source: 'jira',
    kind: 'jira.issue',
    occurredAt,
    author: SOFIA,
    content: {
      project: fields.key.split('-')[0],
      issueType: 'Story',
      status: { name: 'Done', category: 'done' },
      resolution: 'Done',
      fixVersions: [],
      components: [],
      labels: [],
      epicKey: null,
      description: null,
      ...fields,
    },
  };
}

export function comment(
  issueKey: string,
  id: string,
  body: unknown,
  author = SOFIA,
  occurredAt = day('2026-06-03'),
): ItemOf<'jira.comment'> {
  return {
    id: `jira:${issueKey}#comment/${id}`,
    source: 'jira',
    kind: 'jira.comment',
    occurredAt,
    author,
    content: { issueKey, body },
  };
}

const version = (
  project: string,
  name: string,
  releaseDate: string | null,
  released: boolean,
) =>
  ({
    id: `jira:version/${project}/${name}`,
    source: 'jira',
    kind: 'jira.version',
    occurredAt: day('2026-01-01'),
    author: null,
    content: { project, name, releaseDate, released },
  }) satisfies SourceItem;

const SERVICE = `export class TravelProtectionService {
  complete(order: Order) {
    this.receipts.sendPaymentReceipt(order);
  }
}
`;

/** The demo's travel protection and 3DS, as Jira and git would give them. */
export const FIXTURE_ITEMS: SourceItem[] = [
  issue({
    key: 'TRV-52',
    summary: 'Sell travel protection at checkout',
    components: ['Travel protection'],
    fixVersions: ['2.2.0'],
    description: doc(
      p('Offer travel protection as an add-on when booking.'),
      h('Acceptance criteria'),
      ul(
        'The customer receives the payment receipt; no separate travel protection email.',
        'Travel protection must cost 4% of the booking.',
      ),
    ),
  }),
  comment(
    'TRV-52',
    '10012',
    doc(p('The insurer requires a policy email. Follow-up in TRV-61.')),
  ),
  issue(
    {
      key: 'TRV-61',
      summary: 'Send the travel protection policy email',
      components: ['Travel protection'],
      status: { name: 'To Do', category: 'new' },
      resolution: null,
      fixVersions: ['2.5.0'],
      description: doc(
        h('Acceptance criteria'),
        ul('After purchase, the customer should receive a policy email.'),
      ),
    },
    day('2026-10-02'),
  ),
  issue({
    key: 'TRV-48',
    summary: 'Bundle travel protection by default',
    components: ['Travel protection'],
    resolution: "Won't Do",
    description: doc(
      p('Travel protection will be added to every booking by default.'),
    ),
  }),
  issue(
    {
      key: 'PAY-7',
      summary: 'Amex through 3DS',
      labels: ['3DS'],
      fixVersions: ['2.3.2'],
      description: doc(
        h('Acceptance criteria'),
        ul('Amex cards must go through 3DS.'),
      ),
    },
    day('2026-10-06'),
  ),
  version('TRV', '2.2.0', '2026-06-10', true),
  version('TRV', '2.5.0', '2026-12-01', false),
  version('PAY', '2.3.2', '2026-10-06', true),
  {
    id: 'git:relay-web@9c1d2e0',
    source: 'git',
    kind: 'git.commit',
    occurredAt: day('2026-10-05'),
    author: ANA,
    content: {
      repo: 'relay-web',
      sha: '9c1d2e0',
      parents: ['b72a910'],
      subject: 'PAY-7 send Amex through 3DS',
      body: '',
      mainline: true,
      firstTag: 'v2.3.2',
      files: [{ path: 'config/payments.yaml', change: 'M' }],
    },
  },
  {
    id: 'git:relay-web#HEAD/src/travel/TravelProtectionService.ts',
    source: 'git',
    kind: 'git.file',
    occurredAt: day('2026-06-08'),
    author: null,
    content: {
      repo: 'relay-web',
      rev: 'HEAD',
      path: 'src/travel/TravelProtectionService.ts',
      blob: '5e1f',
      text: SERVICE,
    },
  },
];

/** A second author, for tests that need one. */
export const FIXTURE_PEOPLE = { SOFIA, LIAM, ANA };

// ── Stand-in extractors ─────────────────────────────────────────────

/** Top-level ADF blocks as passages, list items one each, under their heading. */
function adfPassages(
  value: unknown,
  base: Omit<PassageDraft, 'locator' | 'headingPath' | 'text'>,
  prefix: string,
): PassageDraft[] {
  const blocks = (value as { content?: unknown[] } | null)?.content ?? [];
  const out: PassageDraft[] = [];
  let heading: string[] = [];
  blocks.forEach((block, index) => {
    const node = block as { type?: string; content?: unknown[] };
    if (node.type === 'heading') {
      heading = [adfText(node).trim()];
      return;
    }
    const parts = node.type === 'bulletList' ? (node.content ?? []) : [node];
    parts.forEach((part, at) => {
      const words = adfText(part).trim();
      if (!words) return;
      out.push({
        ...base,
        locator: `${prefix}/${index}${parts.length > 1 || node.type === 'bulletList' ? `.${at}` : ''}`,
        headingPath: heading,
        text: words,
      });
    });
  });
  return out;
}

const jiraText: ItemExtractor = {
  id: 'fixture.jira-text',
  version: 1,
  kinds: ['jira.issue', 'jira.comment'],
  extract(item) {
    if (item.kind === 'jira.comment') {
      return {
        passages: adfPassages(
          item.content.body,
          {
            kind: 'comment',
            author: item.author,
            writtenAt: item.occurredAt,
            issueKey: item.content.issueKey,
          },
          'body',
        ),
      };
    }
    if (item.kind !== 'jira.issue') return {};
    const base = {
      author: item.author,
      writtenAt: item.occurredAt,
      issueKey: item.content.key,
    };
    return {
      passages: [
        {
          ...base,
          kind: 'summary',
          locator: 'summary',
          headingPath: [],
          text: item.content.summary,
        },
        ...adfPassages(
          item.content.description,
          { ...base, kind: 'spec' },
          'description',
        ),
      ],
    };
  },
};

const commits: ItemExtractor = {
  id: 'fixture.commits',
  version: 1,
  kinds: ['git.commit'],
  extract(item) {
    if (item.kind !== 'git.commit') return {};
    const { repo, sha, subject, body } = item.content;
    return {
      passages: [
        {
          kind: 'commit',
          locator: 'message',
          headingPath: [],
          text: [subject, body].filter(Boolean).join('\n\n'),
          author: item.author,
          writtenAt: item.occurredAt,
          commit: { repo, sha },
        },
      ],
    };
  },
};

export const FIXTURE_EXTRACTORS: Extractors = { items: [jiraText, commits] };

/** Releases from the fixture's versions; relay-web ships in releases. */
export function fixtureReleases(
  items: readonly SourceItem[] = FIXTURE_ITEMS,
): ReleaseIndex {
  const releases = new Map<string, Release>();
  for (const item of items) {
    if (item.kind !== 'jira.version') continue;
    const { project, name, releaseDate, released } = item.content;
    releases.set(`${project}/${name}`, {
      id: `release:${project}/${name}`,
      project,
      name,
      date: releaseDate,
      released,
    });
  }
  return {
    version: (project, name) => releases.get(`${project}/${name}`),
    ofCommit: (repo, sha) =>
      repo === 'relay-web' && sha === '9c1d2e0'
        ? releases.get('PAY/2.3.2')
        : undefined,
    releases: (repo) => repo === 'relay-web',
  };
}
