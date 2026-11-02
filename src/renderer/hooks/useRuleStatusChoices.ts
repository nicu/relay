import { siteStatuses, type SiteStatuses } from '../../shared/rules/statuses';
import { useProjectStatuses } from '../data/useProjectStatuses';

const NONE: SiteStatuses = siteStatuses([]);

/** The site's statuses as the rule form picks and checks them. */
export function useRuleStatusChoices() {
  const statuses = useProjectStatuses(siteStatuses);
  const site = statuses.data ?? NONE;
  return {
    ...site,
    loading: statuses.status === 'loading',
    settled: site.current.size > 0 && statuses.status === 'ready',
  };
}
