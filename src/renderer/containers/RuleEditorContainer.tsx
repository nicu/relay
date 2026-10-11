import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { ProjectStatuses, RuleEntry } from '../../shared/data/rules';
import { formatAge } from '../../shared/format';
import {
  CATEGORY_LABELS,
  CHANGE_LABELS,
  FIELDS,
  ME,
  OP_LABELS,
  emptyValue,
  fieldsFor,
  isGroup,
  needsValue,
  ruleStatuses,
  type Action,
  type ActionKind,
  type Condition,
  type ConditionGroup,
  type ConditionRow,
  type FieldKey,
  type Match,
  type Rule,
  type RuleSubject,
  type StatusRef,
  type Trigger,
  type TriggerType,
  type UserRef,
} from '../../shared/rules/model';
import {
  ACTION_LABELS,
  actionSummary,
  triggersText,
  userName,
  valueText,
} from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { useResortPreview } from '../data/useResortPreview';
import { useRuleHits } from '../data/useRuleHits';
import { useRules } from '../data/useRules';
import { runCommand } from '../hooks/useCommands';
import {
  menuAnchor,
  useContextMenu,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { useDismiss } from '../hooks/useDismiss';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { useStore } from '../hooks/useStore';
import { usePlatform } from '../hooks/usePlatform';
import { RuleEditorLayout } from '../layouts/RuleEditorLayout';
import { isIssueKey } from '../presenters/LinkedTextPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { RuleActionRowPresenter } from '../presenters/RuleActionRowPresenter';
import { RuleActionSettingsPresenter } from '../presenters/RuleActionSettingsPresenter';
import {
  RuleConditionRowPresenter,
  type ConditionValueView,
  type ConditionWarningView,
} from '../presenters/RuleConditionRowPresenter';
import { RuleEditorFooterPresenter } from '../presenters/RuleEditorFooterPresenter';
import { RuleEditorHeaderPresenter } from '../presenters/RuleEditorHeaderPresenter';
import { RuleEditorSectionPresenter } from '../presenters/RuleEditorSectionPresenter';
import { RuleGroupRowPresenter } from '../presenters/RuleGroupRowPresenter';
import { RuleHitsPresenter } from '../presenters/RuleHitsPresenter';
import { RuleOptionsPresenter } from '../presenters/RuleOptionsPresenter';
import { RuleTriggersPresenter } from '../presenters/RuleTriggersPresenter';
import {
  RuleValuePickerPresenter,
  type PickerGroupView,
} from '../presenters/RuleValuePickerPresenter';
import { RuleWhenPresenter } from '../presenters/RuleWhenPresenter';
import {
  Button,
  Checkbox,
  GhostButton,
  InlineInput,
  Notice,
  Popover,
  Segmented,
} from '../primitives';
import { ACTION_GROUPS, ACTION_IDENTITY, defaultAction } from './RulesModel';
import { useRulesCursor } from './RulesCursor';

/** Text fields save after this pause; everything else saves at once. */
const TYPING_DELAY = 500;
const SAVED_FLASH = 1500;

const SCOPE_HEADINGS = {
  event: 'The change',
  issue: 'The issue',
  day: 'The day',
} as const;

const MATCHES: { value: Match; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'any', label: 'Any' },
];

/** Where a condition row lives: top level, or inside a group. */
interface RowPath {
  index: number;
  row?: number;
}

type Pop =
  | { kind: 'when' }
  | { kind: 'value'; index: number }
  | { kind: 'group'; index: number }
  | { kind: 'action'; index: number };

interface Replacement {
  from: StatusRef;
  to: StatusRef;
  count: number;
  checked: boolean;
}

// The editor's focus requests already served (↵ in the list bumps it).
let focusServed = 0;

/** The right panel on Flow → Rules: the open rule's editor. */
export function RuleEditorContainer() {
  const [cursor] = useRulesCursor();
  const rules = useRules();
  const all = rules.data?.rules;
  const entry = all?.find((e) => e.rule.id === cursor.current);
  if (!all || !entry) {
    return (
      <MessagePresenter
        title={rules.status === 'loading' ? 'Loading…' : 'No rule open'}
        detail={
          rules.status === 'loading'
            ? undefined
            : 'Pick a rule in the list, or start a new one.'
        }
      />
    );
  }
  return (
    <RuleEditor
      key={entry.rule.id}
      entry={entry}
      all={all}
      focusEditor={cursor.focusEditor}
    />
  );
}

function statusKey(projectKey: string, id: string) {
  return `${projectKey}/${id}`;
}

function RuleEditor({
  entry,
  all,
  focusEditor,
}: {
  entry: RuleEntry;
  all: RuleEntry[];
  focusEditor: number;
}) {
  const { shortcutFor } = usePlatform();
  const now = useNow();
  const openMenu = useContextMenu();
  const linkFor = useIssueLinks();
  const statuses = useProjectStatuses();
  const hits = useRuleHits(entry.rule.id);
  const resort = useResortPreview();
  const save = useMutation('ruleSave', { undoable: false });
  const reset = useMutation('ruleReset');
  const replaceStatus = useMutation('ruleReplaceStatus');
  const resortRun = useMutation('rulesResort');
  const resortPref = useStore('app.preferences').rulesResort;

  // ── Draft and autosave ───────────────────────────────────────────────
  const [draft, setDraft] = useState(entry.rule);
  const draftRef = useRef(draft);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save.run);
  saveRef.current = save.run;
  const [saved, setSaved] = useState(false);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [edited, setEdited] = useState(false);
  const [resortLeft, setResortLeft] = useState(false);

  const commit = useCallback(() => {
    timer.current = null;
    void saveRef.current({ rule: draftRef.current }).then(() => {
      if (timer.current) return;
      setSaved(true);
      if (flash.current) clearTimeout(flash.current);
      flash.current = setTimeout(() => setSaved(false), SAVED_FLASH);
    });
  }, []);

  const update = (next: Rule, typing = false) => {
    draftRef.current = next;
    setDraft(next);
    setEdited(true);
    setResortLeft(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(commit, typing ? TYPING_DELAY : 0);
  };

  // Changes from elsewhere (the list's switch, Reset, another window).
  const serverRule = JSON.stringify(entry.rule);
  useEffect(() => {
    if (timer.current) return;
    draftRef.current = entry.rule;
    setDraft(entry.rule);
  }, [serverRule]);

  // Leaving the rule saves what is still waiting.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        commit();
      }
      if (flash.current) clearTimeout(flash.current);
    },
    [commit],
  );

  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusEditor <= focusServed) return;
    focusServed = focusEditor;
    nameRef.current?.focus();
    nameRef.current?.select();
  }, [focusEditor]);

  // ── Popovers ─────────────────────────────────────────────────────────
  const [pop, setPop] = useState<Pop | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  const [pickerText, setPickerText] = useState('');
  const [groupValue, setGroupValue] = useState<number | null>(null);
  const [replacement, setReplacement] = useState<Replacement | null>(null);
  /** The statuses the open picker started with. */
  const pickerStart = useRef<StatusRef[]>([]);

  const closePop = () => {
    if (replacement?.checked) {
      void replaceStatus.run({
        from: replacement.from,
        to: replacement.to,
        except: draftRef.current.id,
      });
    }
    setReplacement(null);
    setPop(null);
    setGroupValue(null);
  };
  useDismiss(pop !== null, [popRef, anchorRef], (reason) => {
    closePop();
    if (reason === 'escape') anchorRef.current?.focus();
  });

  const samePop = (a: Pop | null, b: Pop) =>
    !!a &&
    a.kind === b.kind &&
    ('index' in a ? a.index : -1) === ('index' in b ? b.index : -1);

  const openPop = (next: Pop, event: MouseEvent<HTMLElement>) => {
    if (samePop(pop, next)) {
      closePop();
      return;
    }
    if (replacement?.checked) closePop();
    setReplacement(null);
    anchorRef.current = event.currentTarget;
    setPickerText('');
    setGroupValue(null);
    if (next.kind === 'value') {
      const row = draftRef.current.if.conditions[next.index];
      pickerStart.current =
        !isGroup(row) && FIELDS[row.field].kind === 'status'
          ? [...(row.value as StatusRef[])]
          : [];
    } else if (next.kind === 'action') {
      const action = draftRef.current.then[next.index];
      pickerStart.current =
        action.do === 'transition' && action.to ? [action.to] : [];
    }
    setPop(next);
  };

  const menuAt = (event: MouseEvent<HTMLElement>) =>
    menuAnchor(event.currentTarget);

  // ── Statuses ─────────────────────────────────────────────────────────
  const projects: ProjectStatuses[] = statuses.data ?? [];
  const currentNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const project of projects) {
      for (const status of project.statuses) names.set(status.id, status.name);
    }
    return names;
  }, [projects]);

  const otherRulesWith = (status: StatusRef) =>
    all.filter(
      (e) =>
        e.rule.id !== draftRef.current.id &&
        ruleStatuses(e.rule).some((s) => s.id === status.id),
    ).length;

  /** After a status pick: offer "Also change it in N other rules". */
  const noteReplacement = (start: StatusRef[], next: StatusRef[]) => {
    const removed = start.filter((s) => !next.some((n) => n.id === s.id));
    const added = next.filter((n) => !start.some((s) => s.id === n.id));
    if (removed.length !== 1 || added.length !== 1) {
      setReplacement(null);
      return;
    }
    const count = otherRulesWith(removed[0]);
    setReplacement(
      count > 0
        ? { from: removed[0], to: added[0], count, checked: false }
        : null,
    );
  };

  const statusGroups = (chosen: StatusRef[]): PickerGroupView[] => {
    const groups: PickerGroupView[] = projects.map((project) => ({
      heading: project.projectKey,
      options: project.statuses.map((status) => ({
        id: statusKey(project.projectKey, status.id),
        label: status.name,
        checked: chosen.some((s) => s.id === status.id),
      })),
    }));
    const missing = chosen.filter((s) => !currentNames.has(s.id));
    if (missing.length > 0) {
      groups.push({
        heading: 'Not on this site',
        options: missing.map((s) => ({
          id: statusKey('', s.id || s.name),
          label: s.name,
          checked: true,
        })),
      });
    }
    return groups;
  };

  const statusFromKey = (key: string): StatusRef | null => {
    const slash = key.indexOf('/');
    const projectKey = key.slice(0, slash);
    const id = key.slice(slash + 1);
    const status = projects
      .find((p) => p.projectKey === projectKey)
      ?.statuses.find((s) => s.id === id);
    return status ? { id: status.id, name: status.name, projectKey } : null;
  };

  // ── Conditions ───────────────────────────────────────────────────────
  const onChange = draft.on.some((t) => t.type === 'change');

  const rowAt = (path: RowPath): ConditionRow => {
    const condition = draftRef.current.if.conditions[path.index];
    return path.row === undefined
      ? (condition as ConditionRow)
      : (condition as ConditionGroup).conditions[path.row];
  };

  const setConditions = (conditions: Condition[], typing = false) => {
    const rule = draftRef.current;
    update({ ...rule, if: { ...rule.if, conditions } }, typing);
  };

  const setRow = (path: RowPath, row: ConditionRow | null, typing = false) => {
    const conditions = [...draftRef.current.if.conditions];
    if (path.row === undefined) {
      if (row) conditions[path.index] = row;
      else conditions.splice(path.index, 1);
    } else {
      const group = conditions[path.index] as ConditionGroup;
      const rows = [...group.conditions];
      if (row) rows[path.row] = row;
      else rows.splice(path.row, 1);
      conditions[path.index] = { ...group, conditions: rows };
    }
    setConditions(conditions, typing);
  };

  const freshRow = (): ConditionRow => {
    const fields = fieldsFor(draftRef.current.subject, onChange);
    const preferred: FieldKey[] = ['statusTo', 'status', 'loggedTime'];
    const field = preferred.find((f) => fields.includes(f)) ?? fields[0];
    return { field, op: FIELDS[field].ops[0], value: emptyValue(field) };
  };

  const fieldMenu = (path: RowPath, event: MouseEvent<HTMLElement>) => {
    const row = rowAt(path);
    const fields = fieldsFor(draftRef.current.subject, onChange);
    const entries: MenuEntry[] = [];
    for (const scope of ['event', 'issue', 'day'] as const) {
      const inScope = fields.filter((f) => FIELDS[f].scope === scope);
      if (inScope.length === 0) continue;
      if (entries.length > 0) entries.push({ separator: true });
      entries.push({ header: SCOPE_HEADINGS[scope] });
      for (const field of inScope) {
        entries.push({
          label: FIELDS[field].label,
          run: () =>
            field !== row.field &&
            setRow(path, {
              field,
              op: FIELDS[field].ops[0],
              value: emptyValue(field),
            }),
        });
      }
    }
    if (path.row === undefined) {
      const group = (match: Match) => {
        const conditions = [...draftRef.current.if.conditions];
        conditions[path.index] = { match, conditions: [row] };
        setConditions(conditions);
      };
      entries.push(
        { separator: true },
        { label: 'Any of…', run: () => group('any') },
        { label: 'All of…', run: () => group('all') },
      );
    }
    void openMenu(entries, menuAt(event));
  };

  const opMenu = (path: RowPath, event: MouseEvent<HTMLElement>) => {
    const row = rowAt(path);
    void openMenu(
      FIELDS[row.field].ops.map((op) => ({
        label: OP_LABELS[op],
        run: () =>
          setRow(path, {
            ...row,
            op,
            value:
              needsValue(op) && !needsValue(row.op)
                ? emptyValue(row.field)
                : row.value,
          }),
      })),
      menuAt(event),
    );
  };

  const pickerFor = (path: RowPath): ReactNode => {
    const row = rowAt(path);
    const { kind } = FIELDS[row.field];
    const list = (row.value as unknown[] | null) ?? [];
    const toggleIn = <T,>(items: T[], item: T, same: (a: T) => boolean) =>
      items.some(same) ? items.filter((i) => !same(i)) : [...items, item];

    if (kind === 'status') {
      const chosen = list as StatusRef[];
      return (
        <RuleValuePickerPresenter
          label={FIELDS[row.field].label}
          groups={statusGroups(chosen)}
          empty={
            statuses.status === 'loading'
              ? 'Loading statuses…'
              : 'No statuses yet. They arrive with the next sync.'
          }
          onToggle={(key) => {
            const id = key.slice(key.indexOf('/') + 1);
            const existing = chosen.find((s) => (s.id || s.name) === id);
            const next = existing
              ? chosen.filter((s) => s !== existing)
              : [
                  ...chosen,
                  ...(statusFromKey(key) ? [statusFromKey(key)!] : []),
                ];
            setRow(path, { ...row, value: next });
            if (path.row === undefined) {
              noteReplacement(pickerStart.current, next);
            }
          }}
        />
      );
    }
    if (kind === 'user') {
      const chosen = list as UserRef[];
      const seen = new Map<string, UserRef>([['me', ME]]);
      for (const e of all) {
        for (const c of e.rule.if.conditions.flatMap((c) =>
          isGroup(c) ? c.conditions : [c],
        )) {
          if (FIELDS[c.field].kind !== 'user' || !Array.isArray(c.value)) {
            continue;
          }
          for (const user of c.value as UserRef[]) seen.set(user.id, user);
        }
      }
      for (const user of chosen) seen.set(user.id, user);
      const addTyped = () => {
        const text = pickerText.trim();
        if (!text) return;
        setPickerText('');
        if (chosen.some((u) => u.id === text)) return;
        setRow(path, { ...row, value: [...chosen, { id: text, name: text }] });
      };
      return (
        <RuleValuePickerPresenter
          label={FIELDS[row.field].label}
          groups={[
            {
              options: [...seen.values()].map((user) => ({
                id: user.id,
                label: userName(user),
                checked: chosen.some((u) => u.id === user.id),
              })),
            },
          ]}
          input={{
            value: pickerText,
            placeholder: 'Add an account ID…',
            onChange: setPickerText,
            onSubmit: addTyped,
          }}
          onToggle={(id) =>
            setRow(path, {
              ...row,
              value: toggleIn(chosen, seen.get(id)!, (u) => u.id === id),
            })
          }
        />
      );
    }
    if (kind === 'change' || kind === 'category') {
      const labels: Record<string, string> =
        kind === 'change' ? CHANGE_LABELS : CATEGORY_LABELS;
      const chosen = list as string[];
      return (
        <RuleValuePickerPresenter
          label={FIELDS[row.field].label}
          groups={[
            {
              options: Object.entries(labels).map(([id, label]) => ({
                id,
                label,
                checked: chosen.includes(id),
              })),
            },
          ]}
          onToggle={(id) =>
            setRow(path, {
              ...row,
              value: toggleIn(chosen, id, (v) => v === id),
            })
          }
        />
      );
    }
    // Free text: chips.
    const chosen = list as string[];
    const addTyped = () => {
      const text = pickerText.trim();
      setPickerText('');
      if (text && !chosen.includes(text)) {
        setRow(path, { ...row, value: [...chosen, text] });
      }
    };
    return (
      <RuleValuePickerPresenter
        label={FIELDS[row.field].label}
        groups={[]}
        input={{
          value: pickerText,
          placeholder: 'Type a value, then ↵',
          onChange: setPickerText,
          onSubmit: addTyped,
        }}
        chips={chosen.map((value) => ({ id: value, label: value }))}
        onRemoveChip={(id) =>
          setRow(path, { ...row, value: chosen.filter((v) => v !== id) })
        }
        onToggle={() => {}}
      />
    );
  };

  const valueView = (
    path: RowPath,
    open: boolean,
    onOpen: (event: MouseEvent<HTMLElement>) => void,
  ): ConditionValueView => {
    const row = rowAt(path);
    if (!needsValue(row.op)) return { mode: 'none' };
    switch (FIELDS[row.field].kind) {
      case 'duration':
      case 'number':
        return {
          mode: 'number',
          text: typeof row.value === 'number' ? String(row.value) : '',
          suffix: FIELDS[row.field].kind === 'duration' ? 'h' : undefined,
          onChange: (text) => {
            const value = Number(text);
            setRow(
              path,
              {
                ...row,
                value: text.trim() && Number.isFinite(value) ? value : null,
              },
              true,
            );
          },
        };
      case 'boolean':
        return {
          mode: 'toggle',
          text: row.value ? 'yes' : 'no',
          onToggle: () => setRow(path, { ...row, value: !row.value }),
        };
      case 'filled':
        return { mode: 'none' };
      default:
        return { mode: 'picker', text: valueText(row), open, onOpen };
    }
  };

  const warningsFor = (path: RowPath): ConditionWarningView[] => {
    const row = rowAt(path);
    if (FIELDS[row.field].kind !== 'status' || !Array.isArray(row.value)) {
      return [];
    }
    const warnings: ConditionWarningView[] = [];
    for (const ref of row.value as StatusRef[]) {
      const current = currentNames.get(ref.id);
      if (current && current !== ref.name) {
        warnings.push({
          text: `“${ref.name}” is now called “${current}”.`,
          actionLabel: 'Update',
          onAction: () =>
            setRow(path, {
              ...row,
              value: (row.value as StatusRef[]).map((s) =>
                s.id === ref.id ? { ...s, name: current } : s,
              ),
            }),
        });
      } else if (
        !current &&
        projects.length > 0 &&
        statuses.status === 'ready'
      ) {
        warnings.push({ text: `“${ref.name}” isn’t a status on this site.` });
      }
    }
    return warnings;
  };

  const groupSummary = (group: ConditionGroup) =>
    group.conditions
      .map((row) => {
        const value = valueText(row);
        return `${FIELDS[row.field].label} ${OP_LABELS[row.op]}${value ? ` ${value}` : ''}`;
      })
      .join(' · ');

  const groupMenu = (index: number, event: MouseEvent<HTMLElement>) => {
    const group = draftRef.current.if.conditions[index] as ConditionGroup;
    const setMatch = (match: Match) => {
      const conditions = [...draftRef.current.if.conditions];
      conditions[index] = { ...group, match };
      setConditions(conditions);
    };
    void openMenu(
      [
        { label: 'Any of…', run: () => setMatch('any') },
        { label: 'All of…', run: () => setMatch('all') },
        { separator: true },
        {
          label: 'Ungroup',
          run: () => {
            const conditions = [...draftRef.current.if.conditions];
            conditions.splice(index, 1, ...group.conditions);
            setConditions(conditions);
          },
        },
      ],
      menuAt(event),
    );
  };

  const replacementFooter = replacement && (
    <Checkbox
      checked={replacement.checked}
      onChange={(checked) => setReplacement({ ...replacement, checked })}
    >
      {replacement.count === 1
        ? 'Also change it in 1 other rule'
        : `Also change it in ${replacement.count} other rules`}
    </Checkbox>
  );

  const conditionRows = draft.if.conditions.map((condition, index) => {
    if (isGroup(condition)) {
      const open = pop?.kind === 'group' && pop.index === index;
      return (
        <RuleGroupRowPresenter
          key={index}
          match={condition.match === 'any' ? 'Any of' : 'All of'}
          summary={groupSummary(condition)}
          open={open}
          onMatch={(event) => groupMenu(index, event)}
          onOpen={(event) => openPop({ kind: 'group', index }, event)}
          onRemove={() => setRow({ index }, null)}
          popover={
            open && (
              <Popover
                label={condition.match === 'any' ? 'Any of' : 'All of'}
                popoverRef={popRef}
              >
                {condition.conditions.map((_, row) => {
                  const path = { index, row };
                  const valueOpen = groupValue === row;
                  return (
                    <RuleConditionRowPresenter
                      key={row}
                      field={FIELDS[rowAt(path).field].label}
                      op={OP_LABELS[rowAt(path).op]}
                      value={valueView(path, valueOpen, () =>
                        setGroupValue(valueOpen ? null : row),
                      )}
                      onField={(event) => fieldMenu(path, event)}
                      onOp={(event) => opMenu(path, event)}
                      onRemove={() => setRow(path, null)}
                      warnings={warningsFor(path)}
                      below={valueOpen && pickerFor(path)}
                    />
                  );
                })}
                <GhostButton
                  icon="plus"
                  label="Add condition"
                  onClick={() => {
                    const conditions = [...draftRef.current.if.conditions];
                    const group = conditions[index] as ConditionGroup;
                    conditions[index] = {
                      ...group,
                      conditions: [...group.conditions, freshRow()],
                    };
                    setConditions(conditions);
                  }}
                />
              </Popover>
            )
          }
        />
      );
    }
    const path = { index };
    const open = pop?.kind === 'value' && pop.index === index;
    return (
      <RuleConditionRowPresenter
        key={index}
        field={FIELDS[condition.field].label}
        op={OP_LABELS[condition.op]}
        value={valueView(path, open, (event) =>
          openPop({ kind: 'value', index }, event),
        )}
        onField={(event) => fieldMenu(path, event)}
        onOp={(event) => opMenu(path, event)}
        onRemove={() => setRow(path, null)}
        warnings={warningsFor(path)}
        popover={
          open && (
            <Popover
              label={FIELDS[condition.field].label}
              popoverRef={popRef}
              footer={replacementFooter || undefined}
            >
              {pickerFor(path)}
            </Popover>
          )
        }
      />
    );
  });

  // ── Triggers ─────────────────────────────────────────────────────────
  const schedule = draft.on.find(
    (t): t is Extract<Trigger, { type: 'schedule' }> => t.type === 'schedule',
  );
  const setTriggers = (on: Trigger[]) => update({ ...draftRef.current, on });
  const toggleTrigger = (type: TriggerType) => {
    const on = draftRef.current.on;
    if (on.some((t) => t.type === type)) {
      setTriggers(on.filter((t) => t.type !== type));
    } else {
      setTriggers([
        ...on,
        type === 'schedule'
          ? { type, days: [1, 2, 3, 4, 5], at: '09:00' }
          : { type },
      ]);
    }
  };
  const setSchedule = (change: { days?: number[]; at?: string }) =>
    setTriggers(
      draftRef.current.on.map((t) =>
        t.type === 'schedule' ? { ...t, ...change } : t,
      ),
    );

  const setSubject = (subject: RuleSubject) => {
    const rule = draftRef.current;
    if (subject === rule.subject) return;
    const allowed = fieldsFor(subject, true);
    const keep = (row: ConditionRow) => allowed.includes(row.field);
    const conditions = rule.if.conditions
      .map((c) =>
        isGroup(c) ? { ...c, conditions: c.conditions.filter(keep) } : c,
      )
      .filter((c) => (isGroup(c) ? c.conditions.length > 0 : keep(c)));
    update({ ...rule, subject, if: { ...rule.if, conditions } });
  };

  // ── Actions ──────────────────────────────────────────────────────────
  const setActions = (then: Action[], typing = false) =>
    update({ ...draftRef.current, then }, typing);

  const actionMenu = (
    event: MouseEvent<HTMLElement>,
    pick: (kind: ActionKind) => void,
  ) => {
    const entries: MenuEntry[] = [];
    ACTION_GROUPS.forEach((group, index) => {
      if (index > 0) entries.push({ separator: true });
      entries.push({ header: group.title });
      for (const kind of group.kinds) {
        entries.push({
          label:
            group.title === 'Jira'
              ? `${ACTION_LABELS[kind]} · asks first`
              : ACTION_LABELS[kind],
          run: () => pick(kind),
        });
      }
    });
    void openMenu(entries, menuAt(event));
  };

  const [actionDrag, setActionDrag] = useState<number | null>(null);
  const [actionDrop, setActionDrop] = useState<number | null>(null);
  const moveAction = (from: number, to: number) => {
    const then = [...draftRef.current.then];
    const [moved] = then.splice(from, 1);
    then.splice(to > from ? to - 1 : to, 0, moved);
    setActions(then);
  };

  const otherRules = all
    .filter((e) => e.rule.id !== draft.id)
    .map((e) => ({ id: e.rule.id, name: e.rule.name }));

  const actionRows = draft.then.map((action, index) => {
    const open = pop?.kind === 'action' && pop.index === index;
    const identity = ACTION_IDENTITY[action.do];
    const setAction = (next: Action, typing?: boolean) => {
      const then = [...draftRef.current.then];
      then[index] = next;
      setActions(then, typing);
    };
    const statusPicker = action.do === 'transition' && (
      <RuleValuePickerPresenter
        label="Move to"
        groups={statusGroups(action.to ? [action.to] : [])}
        empty="No statuses yet. They arrive with the next sync."
        onToggle={(key) => {
          const to = statusFromKey(key);
          const next = to && to.id !== action.to?.id ? to : null;
          setAction({ ...action, to: next });
          noteReplacement(pickerStart.current, next ? [next] : []);
        }}
      />
    );
    return (
      <RuleActionRowPresenter
        key={index}
        icon={identity.icon}
        tone={identity.tone}
        label={ACTION_LABELS[action.do]}
        summary={actionSummary(action)}
        open={open}
        onKind={(event) =>
          actionMenu(event, (kind) => {
            if (kind !== action.do) setAction(defaultAction(kind));
          })
        }
        onOpen={(event) => openPop({ kind: 'action', index }, event)}
        onRemove={() =>
          setActions(draftRef.current.then.filter((_, i) => i !== index))
        }
        dropBefore={actionDrop === index && actionDrag !== null}
        onDragStart={(event: DragEvent<HTMLDivElement>) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', String(index));
          setActionDrag(index);
        }}
        onDragOver={(event: DragEvent<HTMLDivElement>) => {
          if (actionDrag === null) return;
          event.preventDefault();
          if (actionDrop !== index) setActionDrop(index);
        }}
        onDrop={(event: DragEvent<HTMLDivElement>) => {
          event.preventDefault();
          if (actionDrag !== null && actionDrag !== index) {
            moveAction(actionDrag, index);
          }
          setActionDrag(null);
          setActionDrop(null);
        }}
        onDragEnd={() => {
          setActionDrag(null);
          setActionDrop(null);
        }}
        popover={
          open && (
            <Popover
              label={ACTION_LABELS[action.do]}
              popoverRef={popRef}
              footer={replacementFooter || undefined}
            >
              <RuleActionSettingsPresenter
                action={action}
                onChange={setAction}
                statusPicker={statusPicker}
                rules={otherRules}
              />
            </Popover>
          )
        }
      />
    );
  });

  // ── Header, banner, footer ───────────────────────────────────────────
  const preview = resort.data;
  const resortPending =
    edited && !resortLeft && !!preview && preview.events > 0;
  // Settings → "When I change a rule": always re-sort, never, or ask (the bar).
  useEffect(() => {
    if (!resortPending || resortPref === 'ask') return;
    if (resortPref === 'always') void resortRun.run({});
    setResortLeft(true);
  }, [resortPending, resortPref]);
  const banner =
    resortPending && resortPref === 'ask' && preview ? (
      <Notice
        tone="accent"
        actions={
          <>
            <Button
              variant="flat"
              onClick={() => {
                void resortRun.run({});
                setResortLeft(true);
              }}
            >
              Re-sort
            </Button>
            <Button variant="flat" onClick={() => setResortLeft(true)}>
              Leave
            </Button>
          </>
        }
      >
        {`Would move ${preview.intoNeedsMe} into Needs me and hide ${preview.outOfNeedsMe}`}
      </Notice>
    ) : undefined;

  const hitViews = (hits.data ?? []).map((hit, index) => ({
    id: `${hit.subject}:${hit.at}:${index}`,
    subject: hit.subject,
    isIssue: isIssueKey(hit.subject),
    title: hit.title,
    age: formatAge(hit.at, now),
  }));

  // ⌘⌫ in a text field deletes text, not the rule.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const editing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    if (
      editing &&
      (event.metaKey || event.ctrlKey) &&
      event.key === 'Backspace'
    ) {
      event.stopPropagation();
    }
  };

  const body = (
    <>
      {draft.problem && (
        <Notice icon="warning" tone="warning">
          {draft.problem}
        </Notice>
      )}
      <InlineInput
        variant="title"
        label="Rule name"
        inputRef={nameRef}
        value={draft.name}
        placeholder="Untitled rule"
        onChange={(name) => update({ ...draftRef.current, name }, true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
      />
      <RuleEditorSectionPresenter title="When">
        <RuleWhenPresenter
          triggers={triggersText(draft)}
          open={pop?.kind === 'when'}
          onOpen={(event) => openPop({ kind: 'when' }, event)}
          subject={draft.subject}
          onSubjectChange={setSubject}
          popover={
            pop?.kind === 'when' && (
              <Popover label="Runs" popoverRef={popRef}>
                <RuleTriggersPresenter
                  on={draft.on.map((t) => t.type)}
                  onToggle={toggleTrigger}
                  schedule={schedule ?? null}
                  onDayToggle={(day) =>
                    schedule &&
                    setSchedule({
                      days: schedule.days.includes(day)
                        ? schedule.days.filter((d) => d !== day)
                        : [...schedule.days, day].sort(),
                    })
                  }
                  onTimeChange={(at) =>
                    /^\d{2}:\d{2}$/.test(at) && setSchedule({ at })
                  }
                />
              </Popover>
            )
          }
        />
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter
        title="If"
        accessory={
          <Segmented
            variant="labels"
            label="Match"
            options={MATCHES}
            value={draft.if.match}
            onChange={(match) =>
              update({
                ...draftRef.current,
                if: { ...draftRef.current.if, match },
              })
            }
          />
        }
        addLabel="Add condition"
        onAdd={() =>
          setConditions([...draftRef.current.if.conditions, freshRow()])
        }
      >
        {conditionRows}
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter
        title="Then"
        addLabel="Add action"
        onAdd={(event) =>
          actionMenu(event, (kind) =>
            setActions([...draftRef.current.then, defaultAction(kind)]),
          )
        }
      >
        {actionRows}
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter title="Options">
        <RuleOptionsPresenter
          options={draft.options}
          onChange={(options) => update({ ...draftRef.current, options })}
        />
      </RuleEditorSectionPresenter>
      <RuleEditorSectionPresenter
        title={`Last 30 days · ${hitViews.length} ${hitViews.length === 1 ? 'match' : 'matches'}`}
      >
        <RuleHitsPresenter hits={hitViews} linkFor={linkFor} />
      </RuleEditorSectionPresenter>
    </>
  );

  return (
    <RuleEditorLayout
      onKeyDown={onKeyDown}
      header={<RuleEditorHeaderPresenter hits={entry.hits} saved={saved} />}
      banner={banner}
      body={body}
      footer={
        <RuleEditorFooterPresenter
          shortcut={shortcutFor('rules.dryRunAll')}
          builtIn={!!draft.builtIn}
          onDryRun={() => void runCommand('rules.dryRun', undefined)}
          onDelete={() => void runCommand('rules.delete', undefined)}
          onReset={() => void reset.run({ id: draft.id })}
        />
      }
    />
  );
}
