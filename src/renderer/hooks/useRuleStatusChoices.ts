import { useMemo } from 'react';
import type { ProjectStatuses } from '../../shared/data/rules';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { statusNames } from '../view/ruleConditionShape';
import { nameKey, statusChoices } from '../view/ruleStatuses';

/** The site's statuses as the rule form picks and checks them. */
export function useRuleStatusChoices() {
  const statuses = useProjectStatuses();
  const projects: ProjectStatuses[] = statuses.data ?? [];
  const current = useMemo(() => statusNames(projects), [projects]);
  const choices = useMemo(() => statusChoices(projects), [projects]);
  const names = useMemo(
    () => new Set(choices.map((c) => nameKey(c.name))),
    [choices],
  );
  return {
    choices,
    current,
    names,
    loading: statuses.status === 'loading',
    settled: projects.length > 0 && statuses.status === 'ready',
  };
}
