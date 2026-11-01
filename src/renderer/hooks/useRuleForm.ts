import { useMemo, useRef } from 'react';
import { workingHoursPerDay } from '../../shared/calendar';
import type { RuleEntry } from '../../shared/data/rules';
import { firstEmptyValue } from '../../shared/rules/edit';
import type { Rule } from '../../shared/rules/model';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useRecipes } from '../data/useRecipes';
import { useFocusRequest } from './useFocusRequest';
import { useRuleActions } from './useRuleActions';
import { useRuleConditions } from './useRuleConditions';
import { useRulePopover } from './useRulePopover';
import { useRuleWhen } from './useRuleWhen';
import { useStore } from './useStore';

/**
 * The rule form's state and handlers, over `rule`: one object its child
 * containers share. Every change goes to `onChange`; it saves nothing.
 */
export function useRuleForm({
  rule,
  all,
  focusName,
  focusEmpty,
  onChange,
}: {
  rule: Rule;
  all: RuleEntry[];
  focusName: number;
  focusEmpty: boolean;
  onChange: (rule: Rule, typing: boolean) => void;
}) {
  // Logged time's "a working day": Settings › Working hours less the break.
  const workdayHours = workingHoursPerDay(
    useStore('app.preferences') ?? DEFAULT_PREFERENCES,
  );
  const recipes = useRecipes().data ?? [];

  // The latest rule, also between a change and the parent's next render.
  const draftRef = useRef(rule);
  draftRef.current = rule;
  const latest = () => draftRef.current;
  const edit = (change: (rule: Rule) => Rule, typing = false) => {
    const next = change(draftRef.current);
    draftRef.current = next;
    onChange(next, typing);
  };

  // ↵ in the list or a new rule: the name takes focus, once per request.
  const nameRef = useFocusRequest('rule', focusName);

  // The first top-level value left to pick, focused as a dialog opens.
  const emptyPath = useMemo(
    () => (focusEmpty ? firstEmptyValue(rule) : null),
    // Once, for the dialog's first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [focusEmpty],
  );

  const rules = useMemo(() => all.map((entry) => entry.rule), [all]);
  const editing = { latest, edit };
  return {
    draft: rule,
    rules,
    recipes,
    nameRef,
    ...editing,
    popover: useRulePopover(latest, rules),
    conditions: useRuleConditions(editing, workdayHours, emptyPath),
    when: useRuleWhen(editing),
    actions: useRuleActions(editing),
  };
}

export type RuleForm = ReturnType<typeof useRuleForm>;
