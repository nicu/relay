// The Rules page's rows: the filter switch, a rule's row, an import's
// checklist.

import type { RulesImportPreview } from '../../shared/commands';
import { unknownStatusesText, type RulesFilter } from '../../shared/rules/list';
import type { Rule } from '../../shared/rules/model';
import { ruleSentence } from '../../shared/rules/text';
import type { SegmentedOption } from '../primitives';
import type { ImportChecklistRowView } from '../presenters/ImportChecklistPresenter';

export const RULE_FILTERS: SegmentedOption<RulesFilter>[] = [
  { value: 'all', label: 'All' },
  { value: 'needs_me', label: 'Inbox' },
  { value: 'hide', label: 'Hide' },
  { value: 'act', label: 'Act for me' },
];

/** A rule's row, as `RuleRowPresenter` draws it. */
export const ruleRowView = (rule: Rule) => ({
  name: rule.name,
  tokens: ruleSentence(rule),
  enabled: rule.enabled,
  switchLabel: `${rule.name}: ${rule.enabled ? 'on' : 'off'}`,
});

/** An import's rows; a rule with statuses this site lacks says so. */
export const ruleImportRows = (
  preview: RulesImportPreview,
  chosen: ReadonlySet<string>,
): ImportChecklistRowView[] =>
  preview.entries.map((entry) => ({
    id: entry.rule.id,
    name: entry.rule.name,
    state: entry.state,
    detail: unknownStatusesText(entry.unknownStatuses),
    checked: chosen.has(entry.rule.id),
  }));
