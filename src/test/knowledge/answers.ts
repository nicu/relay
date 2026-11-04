// Knowledge built by hand for answering's golden tests (docs/plans/
// product-knowledge.md §2): the demo's 3DS, checkout rollout and travel
// protection as a projection would hold them, with the real types and no
// extractor, so answers are tested apart from how statements are found.

import { conceptId } from '../../shared/knowledge/concepts';
import { byCodeUnits, idOf } from '../../shared/knowledge/hash';
import type { FileStamp, KnowledgeInput } from '../../shared/knowledge/relate';
import type {
  CodeEvidence,
  CodeEvidenceDraft,
  Concept,
  Correction,
  IdentityRef,
  ItemOf,
  JiraChangelogContent,
  JiraIssueContent,
  Mention,
  Passage,
  PassageKind,
  SourceItem,
  Statement,
  StatementDraft,
} from '../../shared/knowledge/types';

export const day = (iso: string) => Date.parse(`${iso}T09:00:00Z`);

export const PEOPLE = {
  SOFIA: { kind: 'jira', value: 'acc-sofia', name: 'Sofia Reyes' },
  LIAM: { kind: 'jira', value: 'acc-liam', name: 'Liam Chen' },
  ANA: { kind: 'git', value: 'ana@acme.example', name: 'Ana Pop' },
} satisfies Record<string, IdentityRef>;

type Frame = Partial<
  Omit<StatementDraft, 'sentence' | 'start' | 'end' | 'concepts'>
> & {
  /** Concept names; the first is the subject, the rest objects. */
  concepts: string[];
};

/** A knowledge set and the log items it reads, put together one piece at a time. */
export function knowledgeBuilder() {
  const items: SourceItem[] = [];
  const concepts = new Map<string, Concept>();
  const passages: Passage[] = [];
  const statements: Statement[] = [];
  const code: CodeEvidence[] = [];
  const files: FileStamp[] = [];
  const corrections: Correction[] = [];
  const issues = new Map<string, JiraIssueContent>();

  const concept = (name: string, more: Partial<Concept> = {}) => {
    const id = conceptId(name);
    concepts.set(id, {
      id,
      name,
      aliases: [],
      parents: [],
      paths: [],
      state: 'accepted',
      origins: ['component'],
      seenIn: [],
      ...more,
    });
    return id;
  };

  const passage = (
    itemId: string,
    fields: {
      locator: string;
      kind: PassageKind;
      text: string;
      headingPath?: string[];
      author?: IdentityRef | null;
      writtenAt: number;
      issueKey?: string;
      commit?: { repo: string; sha: string; mainline?: boolean };
    },
  ): Passage => {
    const issue = fields.issueKey ? issues.get(fields.issueKey) : undefined;
    const one: Passage = {
      id: idOf('passage', itemId, fields.locator),
      itemId,
      locator: fields.locator,
      kind: fields.kind,
      headingPath: fields.headingPath ?? [],
      text: fields.text,
      author: fields.author ?? null,
      writtenAt: fields.writtenAt,
      context: {
        ...(issue && {
          issue: {
            key: issue.key,
            category: issue.status.category,
            resolution: issue.resolution,
            fixVersions: [...issue.fixVersions].sort(byCodeUnits),
            project: issue.project,
          },
        }),
        ...(fields.commit && {
          commit: {
            repo: fields.commit.repo,
            sha: fields.commit.sha,
            mainline: fields.commit.mainline ?? true,
          },
        }),
      },
    };
    passages.push(one);
    return one;
  };

  const statement = (
    on: Passage,
    sentence: string,
    frame: Frame,
  ): Statement => {
    const start = on.text.indexOf(sentence);
    if (start < 0) throw new Error(`“${sentence}” isn't in its passage`);
    const kind = frame.kind ?? 'behaviour';
    const one: Statement = {
      id: idOf('statement', on.id, start, start + sentence.length, kind),
      passageId: on.id,
      sentence,
      start,
      end: start + sentence.length,
      kind,
      modality: frame.modality ?? 'does',
      positive: frame.positive ?? true,
      behaviour: frame.behaviour ?? [],
      quantities: frame.quantities ?? [],
      concepts: frame.concepts.map((name, index) => ({
        conceptId: conceptId(name),
        role: index === 0 ? ('subject' as const) : ('object' as const),
      })),
    };
    statements.push(one);
    return one;
  };

  const builder = {
    concept,
    issue(
      fields: Partial<JiraIssueContent> &
        Pick<JiraIssueContent, 'key' | 'summary'>,
      occurredAt = day('2026-06-01'),
      author: IdentityRef = PEOPLE.SOFIA,
    ) {
      const content: JiraIssueContent = {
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
      };
      issues.set(content.key, content);
      const itemId = `jira:${content.key}`;
      items.push({
        id: itemId,
        source: 'jira',
        kind: 'jira.issue',
        occurredAt,
        author,
        content,
      });
      passage(itemId, {
        locator: 'summary',
        kind: 'summary',
        text: content.summary,
        author,
        writtenAt: occurredAt,
        issueKey: content.key,
      });
      let index = 0;
      return {
        /** A paragraph or list item of its description. */
        spec(text: string, headingPath: string[] = []) {
          return passage(itemId, {
            locator: `description/p${index++}`,
            kind: 'spec',
            text,
            headingPath,
            author,
            writtenAt: occurredAt,
            issueKey: content.key,
          });
        },
      };
    },
    comment(
      issueKey: string,
      id: string,
      text: string,
      author: IdentityRef,
      at: number,
    ) {
      const itemId = `jira:${issueKey}#comment/${id}`;
      items.push({
        id: itemId,
        source: 'jira',
        kind: 'jira.comment',
        occurredAt: at,
        author,
        content: { issueKey, body: null },
      });
      return passage(itemId, {
        locator: 'body/p0',
        kind: 'comment',
        text,
        author,
        writtenAt: at,
        issueKey,
      });
    },
    version(
      project: string,
      name: string,
      releaseDate: string | null,
      released: boolean,
    ) {
      items.push({
        id: `jira:version/${project}/${name}`,
        source: 'jira',
        kind: 'jira.version',
        occurredAt: day('2026-01-01'),
        author: null,
        content: { project, name, releaseDate, released },
      });
    },
    tag(repo: string, name: string, sha: string, at: number) {
      items.push({
        id: `git:${repo}#tag/${name}`,
        source: 'git',
        kind: 'git.tag',
        occurredAt: at,
        author: null,
        content: { repo, name, sha },
      });
    },
    commit(
      content: Omit<
        ItemOf<'git.commit'>['content'],
        'parents' | 'body' | 'files'
      > & { body?: string },
      at: number,
    ) {
      const itemId = `git:${content.repo}@${content.sha}`;
      items.push({
        id: itemId,
        source: 'git',
        kind: 'git.commit',
        occurredAt: at,
        author: PEOPLE.ANA,
        content: { parents: [], body: '', files: [], ...content },
      });
      return passage(itemId, {
        locator: 'message',
        kind: 'commit',
        text: content.subject,
        author: PEOPLE.ANA,
        writtenAt: at,
        commit: {
          repo: content.repo,
          sha: content.sha,
          mainline: content.mainline,
        },
      });
    },
    changelog(issueKey: string, entries: JiraChangelogContent['entries']) {
      items.push({
        id: `jira:${issueKey}#changelog`,
        source: 'jira',
        kind: 'jira.changelog',
        occurredAt: entries.at(-1)?.at ?? 0,
        author: null,
        content: { issueKey, entries },
      });
    },
    statement,
    code(
      draft: Omit<CodeEvidenceDraft, 'conceptIds'> & { concepts: string[] },
      readAt: number,
    ) {
      const { concepts: names, ...rest } = draft;
      const itemId = `git:${rest.repo}#${rest.rev}/${rest.path}`;
      const one: CodeEvidence = {
        ...rest,
        id: idOf(
          'code',
          itemId,
          rest.repo,
          rest.rev,
          rest.path,
          rest.line,
          rest.kind,
          rest.detail,
        ),
        itemId,
        conceptIds: names.map(conceptId).sort(byCodeUnits),
      };
      code.push(one);
      if (!files.some((file) => file.id === itemId))
        files.push({ id: itemId, occurredAt: readAt });
      return one;
    },
    correct(correction: Correction) {
      corrections.push(correction);
    },
    /** The input `relate` takes; mentions are every concept term found in a passage. */
    build(): KnowledgeInput {
      const sortedConcepts = [...concepts.values()].sort((a, b) =>
        byCodeUnits(a.id, b.id),
      );
      const mentions: Mention[] = [];
      for (const one of passages) {
        const lower = one.text.toLowerCase();
        for (const concept of sortedConcepts) {
          for (const term of [concept.name, ...concept.aliases]) {
            const at = lower.indexOf(term.toLowerCase());
            if (at >= 0)
              mentions.push({
                passageId: one.id,
                conceptId: concept.id,
                start: at,
                end: at + term.length,
              });
          }
        }
      }
      const byId = <T extends { id: string }>(a: T, b: T) =>
        byCodeUnits(a.id, b.id);
      return {
        set: {
          concepts: sortedConcepts,
          passages: [...passages].sort(byId),
          mentions: mentions.sort(
            (a, b) =>
              byCodeUnits(a.passageId, b.passageId) ||
              a.start - b.start ||
              a.end - b.end,
          ),
          statements: [...statements].sort(byId),
          code: [...code].sort(byId),
        },
        items: [...items].sort(byId),
        corrections: [...corrections],
        files: [...files].sort(byId),
      };
    },
  };
  return builder;
}

const SERVICE = 'src/travel/TravelProtectionService.ts';

/**
 * The demo's evidence (plan §2): PAY's 3DS brands and new checkout, TRV's
 * travel protection. Returns the builder too, for tests that add to it.
 */
export function demoKnowledge() {
  const k = knowledgeBuilder();
  k.concept('3DS', { aliases: ['3-D Secure'], origins: ['label'] });
  k.concept('Checkout', { aliases: ['new checkout'] });
  k.concept('Travel protection');
  k.concept('Payment receipt', { origins: ['identifier', 'phrase'] });

  k.version('PAY', '2.3.0', '2026-08-04', true);
  k.version('PAY', '2.3.2', '2026-10-06', true);
  k.version('TRV', '2.2.0', '2026-06-10', true);
  k.version('TRV', '2.4.0', '2026-11-03', false);
  k.version('TRV', '2.5.0', '2026-12-01', false);
  k.tag('relay-web', 'v2.3.0', 'a11ce00', day('2026-08-04'));
  k.tag('relay-web', 'v2.3.2', '9c1d2e0', day('2026-10-06'));

  // 3DS: Amex joined Visa and Mastercard in 2.3.2.
  const pay7 = k.issue(
    {
      key: 'PAY-7',
      summary: 'Amex through 3DS',
      labels: ['3DS'],
      fixVersions: ['2.3.2'],
    },
    day('2026-09-20'),
    PEOPLE.LIAM,
  );
  k.statement(
    pay7.spec('Amex cards must go through 3DS.', ['Acceptance criteria']),
    'Amex cards must go through 3DS.',
    {
      concepts: ['3DS'],
      modality: 'must',
      behaviour: ['go'],
    },
  );
  k.commit(
    {
      repo: 'relay-web',
      sha: '9c1d2e0',
      subject: 'PAY-7 send Amex through 3DS',
      mainline: true,
      firstTag: 'v2.3.2',
    },
    day('2026-10-05'),
  );
  const brands = (rev: string, value: string[], at: number) =>
    k.code(
      {
        repo: 'relay-web',
        rev,
        path: 'config/payments.yaml',
        line: 4,
        symbol: 'threeds',
        kind: 'value',
        detail: 'brands',
        value: JSON.stringify(value),
        concepts: ['3DS'],
      },
      at,
    );
  brands('v2.3.0', ['visa', 'mastercard'], day('2026-08-04'));
  brands('v2.3.2', ['visa', 'mastercard', 'amex'], day('2026-10-06'));
  brands('HEAD', ['visa', 'mastercard', 'amex'], day('2026-11-01'));

  // Checkout: rolled out to everyone in Jira, still behind its flag in code.
  const pay38 = k.issue(
    {
      key: 'PAY-38',
      summary: 'Roll out new checkout to 100%',
      fixVersions: ['2.3.2'],
    },
    day('2026-10-03'),
  );
  k.statement(
    pay38.spec('The new checkout is rolled out to 100% of users.', [
      'Acceptance criteria',
    ]),
    'The new checkout is rolled out to 100% of users.',
    {
      concepts: ['Checkout'],
      behaviour: ['roll'],
      quantities: [{ value: 100, unit: '%', text: '100%' }],
    },
  );
  const pay40 = k.issue(
    {
      key: 'PAY-40',
      summary: 'Remove the newFlow flag',
      status: { name: 'To Do', category: 'new' },
      resolution: null,
    },
    day('2026-10-04'),
  );
  k.statement(
    pay40.spec('The checkout.newFlow flag must be removed from CheckoutPage.'),
    'The checkout.newFlow flag must be removed from CheckoutPage.',
    { concepts: ['Checkout'], modality: 'must', behaviour: ['remove'] },
  );
  k.code(
    {
      repo: 'relay-web',
      rev: 'HEAD',
      path: 'src/checkout/CheckoutPage.tsx',
      line: 12,
      symbol: 'CheckoutPage',
      kind: 'guard',
      detail: 'checkout.newFlow',
      concepts: ['Checkout'],
    },
    day('2026-11-01'),
  );

  // Travel protection: receipt only today, a policy email planned.
  const trv52 = k.issue(
    {
      key: 'TRV-52',
      summary: 'Sell travel protection at checkout',
      components: ['Travel protection'],
      fixVersions: ['2.2.0'],
    },
    day('2026-05-20'),
  );
  trv52.spec('Offer travel protection as an add-on when booking.');
  const receipt =
    'The customer receives the payment receipt; no separate travel protection email.';
  k.statement(trv52.spec(receipt, ['Acceptance criteria']), receipt, {
    concepts: ['Travel protection', 'Payment receipt'],
    positive: false,
    behaviour: ['receive'],
  });
  const price = 'Travel protection must cost 4% of the booking.';
  k.statement(trv52.spec(price, ['Acceptance criteria']), price, {
    concepts: ['Travel protection'],
    modality: 'must',
    behaviour: ['cost'],
    quantities: [{ value: 4, unit: '%', text: '4%' }],
  });
  k.comment(
    'TRV-52',
    '10012',
    'The insurer requires a policy email for travel protection. Follow-up in TRV-61.',
    PEOPLE.SOFIA,
    day('2026-09-28'),
  );
  const trv61 = k.issue(
    {
      key: 'TRV-61',
      summary: 'Send the travel protection policy email',
      components: ['Travel protection'],
      status: { name: 'To Do', category: 'new' },
      resolution: null,
      fixVersions: ['2.5.0'],
    },
    day('2026-09-29'),
  );
  const policy = 'After purchase, the customer should receive a policy email.';
  k.statement(trv61.spec(policy, ['Acceptance criteria']), policy, {
    concepts: ['Travel protection'],
    modality: 'should',
    behaviour: ['receive'],
  });
  k.changelog('TRV-61', [
    {
      id: '301',
      at: day('2026-10-02'),
      author: PEOPLE.SOFIA,
      field: 'Fix Version',
      from: '2.4.0',
      to: null,
    },
    {
      id: '301',
      at: day('2026-10-02'),
      author: PEOPLE.SOFIA,
      field: 'Fix Version',
      from: null,
      to: '2.5.0',
    },
  ]);
  const trv48 = k.issue({
    key: 'TRV-48',
    summary: 'Bundle travel protection by default',
    components: ['Travel protection'],
    resolution: "Won't Do",
  });
  const bundled =
    'Travel protection will be added to every booking by default.';
  k.statement(trv48.spec(bundled), bundled, {
    concepts: ['Travel protection'],
    modality: 'will',
    behaviour: ['add'],
  });
  const trv55 = k.issue(
    {
      key: 'TRV-55',
      summary: 'Travel protection refunds',
      components: ['Travel protection'],
      fixVersions: ['2.2.0'],
    },
    day('2026-06-02'),
  );
  const refunds = 'Travel protection is refunded within 14 days of purchase.';
  k.statement(trv55.spec(refunds, ['Acceptance criteria']), refunds, {
    concepts: ['Travel protection'],
    behaviour: ['refund'],
    quantities: [{ value: 14, unit: 'day', text: '14 days' }],
  });
  k.code(
    {
      repo: 'relay-web',
      rev: 'HEAD',
      path: SERVICE,
      line: 3,
      symbol: 'TravelProtectionService.complete',
      kind: 'call',
      detail: 'sendPaymentReceipt',
      concepts: ['Travel protection', 'Payment receipt'],
    },
    day('2026-11-01'),
  );
  k.code(
    {
      repo: 'relay-web',
      rev: 'HEAD',
      path: SERVICE,
      line: 1,
      symbol: null,
      kind: 'value',
      detail: 'REFUND_WINDOW_DAYS',
      value: '30',
      concepts: ['Travel protection'],
    },
    day('2026-11-01'),
  );
  return k;
}

/**
 * The same question with nothing written down: travel protection only
 * named in a pricing issue's title, no concept, no statement.
 */
export function bareKnowledge() {
  const k = knowledgeBuilder();
  k.issue(
    { key: 'TRV-50', summary: 'Travel protection pricing' },
    day('2026-04-01'),
  );
  k.issue(
    { key: 'PAY-12', summary: 'Show card brands at checkout' },
    day('2026-04-02'),
  );
  k.code(
    {
      repo: 'relay-api',
      rev: 'HEAD',
      path: 'src/Billing/Invoice.cs',
      line: 7,
      symbol: 'Invoice.Total',
      kind: 'call',
      detail: 'Round',
      concepts: [],
    },
    day('2026-11-01'),
  );
  return k;
}

/** Passages with any of the words, most matched first: a stand-in for main's BM25. */
export function hitsFor(input: KnowledgeInput, words: string[]): string[] {
  const wanted = words.map((word) => word.toLowerCase());
  return input.set.passages
    .map((one) => ({
      id: one.id,
      score: wanted.filter((word) => one.text.toLowerCase().includes(word))
        .length,
    }))
    .filter((one) => one.score > 0)
    .sort((a, b) => b.score - a.score || byCodeUnits(a.id, b.id))
    .map((one) => one.id);
}
