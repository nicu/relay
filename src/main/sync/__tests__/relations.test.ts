// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  topics,
  type IssueListView,
  type Topic,
} from '../../../shared/data/topics';
import { ISSUE_ROW_TOPICS, relateTopics } from '../relations';

/** What changes with `topic`, by the relations alone. */
function relatedTo(
  topic: Topic,
  {
    details = [] as Topic[],
    epics = [] as Topic[],
    projects = [] as Topic[],
    releases = [] as Topic[],
    holding = [] as IssueListView[],
  } = {},
) {
  const relations: ((topic: Topic) => Topic[])[] = [];
  relateTopics(
    { relate: (related) => void relations.push(related) },
    {
      issues: { listsHolding: () => holding },
      detailTopics: new Set(details),
      epicTopics: new Set(epics),
      projectTopics: new Set(projects),
      releaseTopics: new Set(releases),
    },
  );
  return new Set(relations.flatMap((related) => related(topic)));
}

const search = topics.search();
const inbox = topics.inbox();
const triage = topics.list('triage');
const sidebarEpics = topics.list('epics');
const epicTopic = topics.list('epic:NW-1');
const issueTopic = topics.issue('NW-2');

describe('what refreshes what', () => {
  it('search follows the lists, issues and the inbox', () => {
    for (const topic of [topics.list('assigned'), issueTopic, inbox]) {
      expect(relatedTo(topic)).toContain(search);
    }
    expect(relatedTo(topics.worklogs('2026-10-26'))).not.toContain(search);
  });

  it('an issue’s read refreshes every list that shows its row', () => {
    expect([...relatedTo(issueTopic)]).toEqual(
      expect.arrayContaining(ISSUE_ROW_TOPICS),
    );
  });

  it('an issue’s read reaches only the epics holding it', () => {
    const related = relatedTo(issueTopic, {
      epics: [epicTopic, topics.list('epic:NW-9')],
      holding: ['epic:NW-1'],
    });
    expect(related).toContain(epicTopic);
    expect(related).not.toContain(topics.list('epic:NW-9'));
  });

  it('Triage and the sidebar’s epics don’t refresh each other', () => {
    expect(relatedTo(triage)).not.toContain(sidebarEpics);
    expect(relatedTo(sidebarEpics)).not.toContain(triage);
    expect(relatedTo(triage)).not.toContain(triage);
    expect(relatedTo(topics.list('assigned'))).toContain(triage);
    expect(relatedTo(inbox)).toContain(sidebarEpics);
  });

  it('list syncs and the inbox reach the issues read so far', () => {
    const details = [issueTopic];
    expect(relatedTo(topics.list('assigned'), { details })).toContain(
      issueTopic,
    );
    expect(relatedTo(inbox, { details })).toContain(issueTopic);
    expect(relatedTo(issueTopic, { details })).not.toContain(issueTopic);
  });

  it('list syncs reach the epics read so far, but one epic not another', () => {
    const epics = [epicTopic];
    expect(relatedTo(topics.list('assigned'), { epics })).toContain(epicTopic);
    expect(relatedTo(inbox, { epics })).toContain(epicTopic);
    expect(relatedTo(topics.list('epic:NW-9'), { epics })).not.toContain(
      epicTopic,
    );
  });

  it('a project’s list and an epic’s refresh each other, and follow the rest', () => {
    const projectTopic = topics.list('project:NW');
    const epics = [epicTopic];
    const projects = [projectTopic];
    expect(relatedTo(epicTopic, { epics, projects })).toContain(projectTopic);
    expect(relatedTo(projectTopic, { epics, projects })).toContain(epicTopic);
    expect(relatedTo(topics.list('assigned'), { projects })).toContain(
      projectTopic,
    );
    expect(
      relatedTo(issueTopic, { projects, holding: ['project:NW'] }),
    ).toContain(projectTopic);
    expect(relatedTo(projectTopic)).toContain(topics.list('assigned'));
  });

  it('a release’s list refreshes with the epics and projects, and the rest', () => {
    const releaseTopic = topics.list('release:#4.2');
    const projectTopic = topics.list('project:NW');
    const epics = [epicTopic];
    const projects = [projectTopic];
    const releases = [releaseTopic];
    const all = { epics, projects, releases };
    expect(relatedTo(epicTopic, all)).toContain(releaseTopic);
    expect(relatedTo(projectTopic, all)).toContain(releaseTopic);
    expect(relatedTo(releaseTopic, all)).toContain(epicTopic);
    expect(relatedTo(releaseTopic, all)).toContain(projectTopic);
    expect(relatedTo(topics.list('assigned'), all)).toContain(releaseTopic);
    expect(
      relatedTo(issueTopic, { releases, holding: ['release:#4.2'] }),
    ).toContain(releaseTopic);
    expect(relatedTo(releaseTopic)).toContain(topics.list('assigned'));
  });

  it('an epic’s children show in My work and Inbox too', () => {
    expect([...relatedTo(epicTopic)]).toEqual(
      expect.arrayContaining(ISSUE_ROW_TOPICS),
    );
  });

  it('the inbox follows My work, the weeks and the rules', () => {
    expect(relatedTo(topics.list('assigned'))).toContain(inbox);
    expect(relatedTo(topics.worklogs('2026-10-26'))).toContain(inbox);
    expect(relatedTo(topics.rules())).toContain(inbox);
  });

  it('nothing follows the settings topic', () => {
    expect(relatedTo(topics.settings()).size).toBe(0);
  });
});
