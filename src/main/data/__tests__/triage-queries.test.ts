// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase, testKnowledgeIndex } from '../../../test/db';
import { seedEvidenceTriage } from '../../demo/evidence-triage';
import { createKnowledgeRepository } from '../../db/knowledge';
import { createPeopleRepository } from '../../db/people';
import { createSearchRepository } from '../../db/search';
import { createTriageRepository } from '../../db/triage';
import { createKnowledgeQueries } from '../knowledge-queries';
import { createTriageMutations } from '../triage-mutations';
import { createTriageQueries } from '../triage-queries';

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
  });
  const mutations = createTriageMutations({ triage, now: () => NOW });
  return { queries, mutations };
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
    // A list of issues gets no similar issues: only the one open does.
    expect(nw310.filter((one) => one.kind === 'sameWords')).toEqual([]);
    // Nothing on record for it, nothing suggested.
    expect(data['NW-312']).toEqual([]);
  });

  it('finds the similar issues of the one issue open, linked ones left out', async () => {
    const { queries } = setup();
    const { data } = await queries.triageSuggestions({ keys: ['NW-310'] });
    const similar = data['NW-310'].filter((one) => one.kind === 'sameWords');
    expect(similar.map((one) => one.value)).toContain('NW-311');
    // Linked already: not suggested.
    expect(similar.map((one) => one.value)).not.toContain('NW-302');
    expect(similar[0].evidence[0].text).not.toBe('');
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
