// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { WORK_WEEK } from '../../../shared/calendar';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { seedEvidenceTriage } from '../../demo/evidence-triage';
import { createInboxRepository } from '../../db/inbox';
import { createIssueRepository } from '../../db/issues';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createPeopleRepository } from '../../db/people';
import { createSearchRepository } from '../../db/search';
import { createTriageRepository } from '../../db/triage';
import { createKnowledgeQueries } from '../knowledge-queries';
import { createTriageMutations } from '../triage-mutations';
import { createTriageQueries } from '../triage-queries';
import { createWaitingReader } from '../waiting';

// Friday 13 Nov 2026, noon: Ana's last activity, 8 days before (Thursday
// noon), is 6 working days back.
const NOW = new Date(2026, 10, 13, 12).getTime();

/** The demo's evidence on the real schema, read as main reads it. */
function setup() {
  const db = testDatabase();
  seedEvidenceTriage(db, NOW);
  createSearchRepository(db, {
    me: () => null,
    richTextFields: () => [],
    now: () => NOW,
  }).catchUp(1000);
  const triage = createTriageRepository(db);
  const knowledge = createKnowledgeQueries({
    repository: createKnowledgeRepository(db, testKnowledgeIndex()),
  });
  const people = createPeopleRepository(db);
  const waiting = createWaitingReader({
    triage,
    issues: createIssueRepository(db),
    inbox: createInboxRepository(db),
    people: () => people.all(),
    me: () => 'demo-me',
    calendar: () => ({ workingDays: WORK_WEEK, daysOff: [] }),
    now: () => NOW,
    commits: () => knowledge.knowledgeLastCommits({}).data,
  });
  const queries = createTriageQueries({
    triage,
    links: (keys) => triage.links(keys),
    mentions: (keys) => triage.mentions(keys),
    openEpics: () => triage.openEpics(['NW']),
    people: () => people.all(),
    me: () => 'demo-me',
    now: () => NOW,
    related: async (keys) => knowledge.knowledgeRelated({ keys }),
    fileAuthors: async (groups) => knowledge.knowledgeFileAuthors({ groups }),
    waiting,
  });
  const mutations = createTriageMutations({ triage, now: () => NOW });
  return { queries, mutations, waiting };
}

describe('triageSuggestions on the demo', () => {
  it('suggests the epic and assignee of the issues it links, and the same words', async () => {
    const { queries } = setup();
    const { data } = await queries.triageSuggestions({
      keys: ['NW-310', 'NW-312'],
    });
    const nw310 = data['NW-310'];
    const epic = nw310.find((one) => one.kind === 'epic');
    expect(epic?.value).toBe('NW-300');
    expect(epic?.evidence[0].text).toBe(
      'NW-301 and NW-302, which it links, are in Refunds v2.',
    );
    const assignee = nw310.find((one) => one.kind === 'assignee');
    expect(assignee?.value).toBe('demo-bogdan');
    expect(assignee?.evidence.map((e) => e.text)).toEqual([
      'Has NW-301 (done 12 days ago) and NW-302 (In Progress), which it links.',
      'Made 4 commits to the files NW-301 and NW-302 changed, most to src/refunds/webhook.ts.',
    ]);
    const words = nw310
      .filter((one) => one.kind === 'sameWords')
      .map((one) => one.value);
    expect(words).toContain('NW-311');
    // Linked already: not a same-words hit.
    expect(words).not.toContain('NW-302');
    // Nothing on record for it, nothing suggested.
    expect(data['NW-312']).toEqual([]);
  });

  it('leaves out a dismissed value, and brings it back with the undo', async () => {
    const { queries, mutations } = setup();
    const params = {
      key: 'NW-310',
      kind: 'assignee' as const,
      value: 'demo-bogdan',
      label: 'Bogdan Ionescu',
    };
    const plan = mutations.triageDismiss.undoable!(params)!;
    const revert = plan.capture();
    plan.apply();
    const after = (await queries.triageSuggestions({ keys: ['NW-310'] })).data;
    expect(after['NW-310'].map((one) => one.kind)).not.toContain('assignee');
    revert();
    const back = (await queries.triageSuggestions({ keys: ['NW-310'] })).data;
    expect(back['NW-310'].map((one) => one.kind)).toContain('assignee');
  });
});

describe('waitingOn on the demo', () => {
  it('waits on Ana, quiet for 6 working days, and Bogdan knows the code', async () => {
    const { queries } = setup();
    const { data } = await queries.waitingOn({ key: 'NW-320' });
    expect(data?.person.name).toBe('Ana Pop');
    expect(data?.why).toBe('review');
    expect(data?.quietDays).toBe(6);
    expect(data?.blocks).toEqual([
      {
        key: 'NW-321',
        summary: 'Signed webhook retries',
        mine: true,
        fixVersions: [],
      },
    ]);
    expect(data?.last.commit).toBeDefined();
    expect(data?.others?.map((one) => one.person.name)).toEqual([
      'Bogdan Ionescu',
      'Tom Becker',
    ]);
  });

  it('waits on nobody for an issue no one holds up', async () => {
    const { queries } = setup();
    expect((await queries.waitingOn({ key: 'NW-310' })).data).toBeNull();
  });
});
