import { chatTrail, keyScope } from '../../shared/assistant-chat';
import { issueTypeKind } from '../../shared/workflow';
import { useIssueField } from '../data/useIssueDetails';
import { useRules } from '../data/useRules';
import { useStore } from './useStore';

/**
 * A chat's trail for its scope key (`chatTrail`): the issue's project and
 * epic read from the stored issue, the project's and the rule's names.
 * The same for the window's chat and the Assistant page's.
 */
export function useChatTrail(key: string | null, epicHint = false) {
  const issue = useIssueField(
    key && !keyScope(key) ? key : '',
    (fields) => fields?.issue,
  ).data;
  const isEpic = epicHint || issueTypeKind(issue?.type ?? '') === 'epic';
  const rules = useRules().data?.rules;
  const keyRule = key?.startsWith('rule:') ? key.slice(5) : undefined;
  const rule = rules?.find((entry) => entry.rule.id === keyRule)?.rule;
  const projects = useStore('jira.projectList');
  const projectName = (projectKey: string) =>
    projects?.find((p) => p.key === projectKey)?.name;
  const trail = chatTrail({
    key,
    isEpic,
    summary: issue?.summary,
    epic: issue?.epic,
    projectName,
    ruleName: rule?.name,
  });
  return { trail, issue, isEpic, rule, keyRule, projectName };
}
