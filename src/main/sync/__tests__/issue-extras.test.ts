// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { toIssueRow } from '../../jira/issues';
import { fakeJira, issueDto, issueHarness } from './issue-data-harness';

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

/** A site with a rich-text field, its edit screens' asks counted. */
function setup() {
  const jira = fakeJira();
  jira.answers.projects = [{ key: 'NW', name: 'Northwind' }];
  jira.answers.fields = [
    {
      id: 'customfield_10050',
      name: 'Notes',
      custom: true,
      schema: { custom: 'com.atlassian.jira:textarea' },
    } as never,
  ];
  const h = issueHarness({ jira });
  h.stores.set('jira.projects', ['NW']);
  const editScreens = () => jira.rawAsked('/editmeta');
  return { ...h, editScreens };
}

describe('opening an issue', () => {
  it('asks its edit screen once per project and type, and never its moves', async () => {
    const { data, jira, editScreens } = setup();
    // On My work, so neither is pruned while the other is read.
    data.issues.replaceList(
      'assigned',
      ['NW-1', 'NW-2'].map((key) => toIssueRow(issueDto(key))!),
    );
    await data.sync.read(topics.issue('NW-1'));
    await data.sync.read(topics.issue('NW-2'));
    expect(editScreens()).toBe(1);
    expect(jira.getIssue).not.toHaveBeenCalled();
  });
});
