import {
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  SCOPE_KINDS,
  scopeOf,
  type WorkScope,
  type ScopeKind,
} from '../../shared/conversations';
import type { Issue } from '../../shared/data/models';
import type { ProjectStatuses, RuleEntry } from '../../shared/data/rules';
import {
  CATEGORY_LABELS,
  CHANGE_LABELS,
  FIELDS,
  ME,
  OP_LABELS,
  ROLE_LABELS,
  emptyValue,
  fieldsFor,
  allowsAction,
  LINK_RELATIONS,
  WORKDAY,
  canStop,
  isEventRule,
  isGroup,
  PLACEHOLDERS,
  PROPOSE_KINDS,
  PROPOSE_LABELS,
  SIGNAL_VALUES,
  WHEN_KINDS,
  needsValue,
  ruleStatuses,
  sameStatus,
  type Action,
  type ActionKind,
  type Condition,
  type ConditionBlock,
  type ConditionGroup,
  type ConditionRow,
  type FieldKey,
  type Match,
  type Rule,
  type StatusRef,
  type UserRef,
  type WhenKind,
} from '../../shared/rules/model';
import {
  ACTION_LABELS,
  actionSummary,
  userName,
  valueText,
  WHEN_CHOICES,
  workdayText,
} from '../../shared/rules/text';
import { workingHoursPerDay } from '../../shared/calendar';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { useStore } from '../hooks/useStore';
import { useMutation } from '../data/useMutation';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { useRecipes } from '../data/useRecipes';
import { targetLabel, type Recipe } from '../../shared/recipes';
import {
  menuAnchor,
  useContextMenu,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { assistantReady, runCommand } from '../hooks/useCommands';
import { useDismiss } from '../hooks/useDismiss';
import { useFocusRequest } from '../hooks/useFocusRequest';
import { useIssueCandidates } from '../hooks/useIssueCandidates';
import { RuleActionRowPresenter } from '../presenters/RuleActionRowPresenter';
import { RuleActionSettingsPresenter } from '../presenters/RuleActionSettingsPresenter';
import {
  RuleConditionRowPresenter,
  type ConditionValueView,
  type ConditionWarningView,
} from '../presenters/RuleConditionRowPresenter';
import { RuleEditorSectionPresenter } from '../presenters/RuleEditorSectionPresenter';
import { RuleGroupRowPresenter } from '../presenters/RuleGroupRowPresenter';
import { RuleOptionsPresenter } from '../presenters/RuleOptionsPresenter';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { type PickerGroupView } from '../presenters/RuleValuePickerPresenter';
import { RuleWhenPresenter } from '../presenters/RuleWhenPresenter';
import { PickerListContainer } from './PickerListContainer';
import { RuleHeadsUpContainer } from './RuleHeadsUpContainer';
import { ValuePickerContainer } from './ValuePickerContainer';
import {
  Checkbox,
  GhostButton,
  InlineInput,
  Notice,
  Popover,
  Segmented,
  type SegmentedOption,
} from '../primitives';
import { defaultAction, switchWhen } from '../../shared/rules/factory';
import { NO_WHEN } from '../../shared/rules/normalize';
import { ACTION_GROUPS, ACTION_IDENTITY } from '../view/ruleActions';
import {
  isStatusKey,
  nameKey,
  statusChoices,
  statusFromKey as statusRefOf,
  statusGroups as statusGroupsOf,
} from '../view/ruleStatuses';

const MATCHES: { value: Match; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'any', label: 'Any' },
];

/** Where a condition row lives: its block, top level or inside a group. */
interface RowPath {
  block: ConditionBlock;
  index: number;
  row?: number;
}

type Pop =
  | { kind: 'value'; block: ConditionBlock; index: number }
  | { kind: 'group'; block: ConditionBlock; index: number }
  | { kind: 'action'; index: number };

interface Replacement {
  from: StatusRef;
  to: StatusRef;
  count: number;
  checked: boolean;
}

/**
 * The rule editor's body: name, When, What happened / On issues where (or
 * If), Then, Options and Heads-up, over `rule`. Every change goes to
 * `onChange`; it saves nothing. The right panel keeps it as a draft until
 * Save (`RuleEditorContainer`), as Rule from an event does until Create
 * (`RuleFromEventContainer`).
 */
export function RuleFormContainer({
  rule,
  all,
  focusName = 0,
  focusEmpty = false,
  onChange,
}: {
  rule: Rule;
  /** Every rule, for pickers and "also change it in N other rules". */
  all: RuleEntry[];
  /** Bumped to focus and select the name (↵ in the list). */
  focusName?: number;
  /**
   * In a dialog: the first value left to pick takes focus as it opens
   * ("Notify me when…"'s Status moved to).
   */
  focusEmpty?: boolean;
  /** `typing`: a keystroke in a text field (the panel saves after a pause). */
  onChange: (rule: Rule, typing: boolean) => void;
}) {
  const openMenu = useContextMenu();
  // Logged time's "a working day": Settings › Working hours less the break.
  const workdayHours = workingHoursPerDay(
    useStore('app.preferences') ?? DEFAULT_PREFERENCES,
  );
  const candidates = useIssueCandidates();
  const statuses = useProjectStatuses();
  const recipes = useRecipes().data ?? [];
  const replaceStatus = useMutation('ruleReplaceStatus');

  // The latest rule, also between a change and the parent's next render.
  const draft = rule;
  const draftRef = useRef(rule);
  draftRef.current = rule;
  const update = (next: Rule, typing = false) => {
    draftRef.current = next;
    onChange(next, typing);
  };

  // ↵ in the list or a new rule: the name takes focus, once per request.
  const nameRef = useFocusRequest('rule', focusName);

  // ── Popovers ─────────────────────────────────────────────────────────
  const [pop, setPop] = useState<Pop | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  // Where the open popover floats: under the part that opened it.
  const [popAnchor, setPopAnchor] = useState<HTMLElement | null>(null);
  const floatAt = popAnchor ? { element: popAnchor } : { x: 0, y: 0 };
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
    setPopAnchor(event.currentTarget);
    setPickerText('');
    setGroupValue(null);
    if (next.kind === 'value') {
      const row = draftRef.current[next.block].conditions[next.index];
      pickerStart.current =
        !isGroup(row) && FIELDS[row.field].kind === 'status'
          ? [...(row.value as StatusRef[])]
          : [];
    } else if (next.kind === 'action') {
      const action = draftRef.current.then[next.index];
      pickerStart.current =
        (action.do === 'transition' || action.do === 'propose') && action.to
          ? [action.to]
          : [];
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

  const choices = useMemo(() => statusChoices(projects), [projects]);
  const knownNames = useMemo(
    () => new Set(choices.map((c) => nameKey(c.name))),
    [choices],
  );

  const otherRulesWith = (status: StatusRef) =>
    all.filter(
      (e) =>
        e.rule.id !== draftRef.current.id &&
        ruleStatuses(e.rule).some((s) => sameStatus(s, status)),
    ).length;

  /** After a status pick: offer "Also change it in N other rules". */
  const noteReplacement = (start: StatusRef[], next: StatusRef[]) => {
    const removed = start.filter((s) => !next.some((n) => sameStatus(n, s)));
    const added = next.filter((n) => !start.some((s) => sameStatus(s, n)));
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

  const statusGroups = (chosen: StatusRef[]): PickerGroupView[] =>
    statusGroupsOf(choices, chosen);
  const isKey = (ref: StatusRef, key: string) => isStatusKey(choices, ref, key);
  const statusFromKey = (key: string) => statusRefOf(choices, key);

  // ── Conditions ───────────────────────────────────────────────────────
  const rowAt = (path: RowPath): ConditionRow => {
    const condition = draftRef.current[path.block].conditions[path.index];
    return path.row === undefined
      ? (condition as ConditionRow)
      : (condition as ConditionGroup).conditions[path.row];
  };

  const setConditions = (
    block: ConditionBlock,
    conditions: Condition[],
    typing = false,
  ) => {
    const rule = draftRef.current;
    update({ ...rule, [block]: { ...rule[block], conditions } }, typing);
  };

  const setRow = (path: RowPath, row: ConditionRow | null, typing = false) => {
    const conditions = [...draftRef.current[path.block].conditions];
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
    setConditions(path.block, conditions, typing);
  };

  const freshRow = (block: ConditionBlock): ConditionRow => {
    const fields = fieldsFor(draftRef.current.when.kind, block);
    const preferred: FieldKey[] = [
      'change',
      'status',
      'loggedTime',
      'mailFrom',
    ];
    const field = preferred.find((f) => fields.includes(f)) ?? fields[0];
    return { field, op: FIELDS[field].ops[0], value: emptyValue(field) };
  };

  const fieldMenu = (path: RowPath, event: MouseEvent<HTMLElement>) => {
    const row = rowAt(path);
    // Each block offers only its own fields (docs/rules.md › Fields).
    const entries: MenuEntry[] = fieldsFor(
      draftRef.current.when.kind,
      path.block,
    ).map((field) => ({
      label: FIELDS[field].label,
      run: () =>
        field !== row.field &&
        setRow(path, {
          field,
          op: FIELDS[field].ops[0],
          value: emptyValue(field),
        }),
    }));
    if (path.row === undefined) {
      const group = (match: Match) => {
        const conditions = [...draftRef.current[path.block].conditions];
        conditions[path.index] = { match, conditions: [row] };
        setConditions(path.block, conditions);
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
    const entries: MenuEntry[] = FIELDS[row.field].ops.map((op) => ({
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
    }));
    // Logged time against the working day's length, whatever it is set to.
    if (row.field === 'loggedTime') {
      entries.push(
        { separator: true },
        ...FIELDS[row.field].ops.map((op): MenuEntry => ({
          label: `${OP_LABELS[op]} ${workdayText(workdayHours)}`,
          checked: row.op === op && row.value === WORKDAY,
          run: () => setRow(path, { ...row, op, value: WORKDAY }),
        })),
      );
    }
    void openMenu(entries, menuAt(event));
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
        <ValuePickerContainer
          label={FIELDS[row.field].label}
          groups={statusGroups(chosen)}
          empty={
            statuses.status === 'loading'
              ? 'Loading statuses…'
              : 'No statuses yet; they’re loading from Jira.'
          }
          onToggle={(key) => {
            const existing = chosen.find((s) => isKey(s, key));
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
        for (const c of [
          ...e.rule.event.conditions,
          ...e.rule.if.conditions,
        ].flatMap((c) => (isGroup(c) ? c.conditions : [c]))) {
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
        <ValuePickerContainer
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
    // One of the analyzer's values: Action required yes, Urgency high…
    if (kind === 'signal') {
      const chosen = list as string[];
      return (
        <ValuePickerContainer
          label={FIELDS[row.field].label}
          groups={[
            {
              options: (SIGNAL_VALUES[row.field] ?? []).map((id) => ({
                id,
                label: id,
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
    if (kind === 'change' || kind === 'category' || kind === 'role') {
      const labels: Record<string, string> =
        kind === 'change'
          ? CHANGE_LABELS
          : kind === 'role'
            ? ROLE_LABELS
            : CATEGORY_LABELS;
      const chosen = list as string[];
      return (
        <ValuePickerContainer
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
          onToggle={(id) => {
            // Any change stands alone: picking it, or a kind, drops the other.
            const rest = id === 'any' ? [] : chosen.filter((v) => v !== 'any');
            setRow(path, {
              ...row,
              value: chosen.includes(id)
                ? chosen.filter((v) => v !== id)
                : [...rest, id],
            });
          }}
        />
      );
    }
    // Free text: chips; a link also offers Jira's default link types.
    const chosen = list as string[];
    const addTyped = () => {
      const text = pickerText.trim();
      setPickerText('');
      if (text && !chosen.includes(text)) {
        setRow(path, { ...row, value: [...chosen, text] });
      }
    };
    const suggested = row.field === 'linkRelation' ? LINK_RELATIONS : [];
    // A glob's own words (`*` any run, `?` one character), with an example.
    const placeholder =
      row.field === 'references'
        ? 'A key like PAY-12, or a component, label or version, then ↵'
        : row.op === 'matches' || row.op === 'notMatches'
          ? row.field === 'mailSubject'
            ? 'A pattern like [PAY]*, then ↵'
            : 'A pattern like *@client.com, then ↵'
          : row.op === 'contains' || row.op === 'notContains'
            ? 'Some of the text, then ↵'
            : row.op === 'startsWith' || row.op === 'notStartsWith'
              ? 'How the text starts, then ↵'
              : row.op === 'endsWith' || row.op === 'notEndsWith'
                ? 'How the text ends, then ↵'
                : 'Type a value, then ↵';
    return (
      <ValuePickerContainer
        label={FIELDS[row.field].label}
        groups={
          suggested.length > 0
            ? [
                {
                  options: suggested.map((value) => ({
                    id: value,
                    label: value,
                    checked: chosen.includes(value),
                  })),
                },
              ]
            : []
        }
        input={{
          value: pickerText,
          placeholder,
          onChange: setPickerText,
          onSubmit: addTyped,
        }}
        chips={chosen
          .filter((value) => !suggested.includes(value))
          .map((value) => ({ id: value, label: value }))}
        onRemoveChip={(id) =>
          setRow(path, { ...row, value: chosen.filter((v) => v !== id) })
        }
        onToggle={(id) =>
          setRow(path, {
            ...row,
            value: chosen.includes(id)
              ? chosen.filter((v) => v !== id)
              : [...chosen, id],
          })
        }
      />
    );
  };

  /**
   * Issue is: the `#` menu's issues (recently open, then My work; typing
   * searches every stored issue), the keys chosen checked first. A pick
   * adds or removes its key.
   */
  const issueMenu = (path: RowPath, event: MouseEvent<HTMLElement>) => {
    const chosen = (rowAt(path).value as string[] | null) ?? [];
    const toggle = (key: string) => {
      const row = rowAt(path);
      const keys = (row.value as string[] | null) ?? [];
      setRow(path, {
        ...row,
        value: keys.includes(key)
          ? keys.filter((k) => k !== key)
          : [...keys, key],
      });
    };
    const pick = (issue: Issue) => toggle(issue.key);
    const known = new Map(candidates.issues.map((i) => [i.key, i]));
    const entries: MenuEntry[] = [
      { header: 'Issue' },
      ...chosen.map((key): MenuEntry => {
        const issue = known.get(key);
        return issue
          ? candidates.row(issue, pick, true)
          : { label: key, checked: true, run: () => toggle(key) };
      }),
      ...candidates.issues
        .filter((issue) => !chosen.includes(issue.key))
        .map((issue) => candidates.row(issue, pick)),
    ];
    void openMenu(entries, menuAt(event), {
      ...candidates.options(pick),
      label: 'Issue',
    });
  };

  // The first top-level value left to pick, focused as a dialog opens.
  const emptyPath = useMemo((): RowPath | null => {
    if (!focusEmpty) return null;
    for (const block of ['event', 'if'] as const) {
      const index = draft[block].conditions.findIndex(
        (c) =>
          !isGroup(c) &&
          needsValue(c.op) &&
          Array.isArray(c.value) &&
          c.value.length === 0,
      );
      if (index >= 0) return { block, index };
    }
    return null;
    // Once, for the dialog's first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusEmpty]);

  const valueView = (
    path: RowPath,
    open: boolean,
    onOpen: (event: MouseEvent<HTMLElement>) => void,
  ): ConditionValueView => {
    const row = rowAt(path);
    if (!needsValue(row.op)) return { mode: 'none' };
    if (row.field === 'issue' || row.field === 'linkedIssue') {
      return {
        mode: 'picker',
        text: valueText(row),
        open: false,
        onOpen: (event) => issueMenu(path, event),
      };
    }
    const { kind } = FIELDS[row.field];
    switch (kind) {
      case 'duration':
      case 'days':
      case 'number':
        // A working day's length: clicking it turns it into those hours.
        if (row.value === WORKDAY) {
          return {
            mode: 'toggle',
            text: workdayText(workdayHours),
            onToggle: () => setRow(path, { ...row, value: workdayHours }),
          };
        }
        return {
          mode: 'number',
          text: typeof row.value === 'number' ? String(row.value) : '',
          suffix:
            kind === 'duration'
              ? 'h'
              : kind === 'days'
                ? 'working days'
                : undefined,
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
        return {
          mode: 'picker',
          text: valueText(row),
          open,
          onOpen,
          autoFocus:
            emptyPath?.block === path.block &&
            emptyPath.index === path.index &&
            path.row === undefined,
        };
    }
  };

  const warningsFor = (path: RowPath): ConditionWarningView[] => {
    const row = rowAt(path);
    if (FIELDS[row.field].kind !== 'status' || !Array.isArray(row.value)) {
      return [];
    }
    const warnings: ConditionWarningView[] = [];
    for (const ref of row.value as StatusRef[]) {
      const current = ref.id
        ? currentNames.get(ref.id)
        : knownNames.has(nameKey(ref.name))
          ? ref.name
          : undefined;
      if (current && current !== ref.name) {
        warnings.push({
          text: `“${ref.name}” is now called “${current}”.`,
          actionLabel: 'Update',
          onAction: () =>
            setRow(path, {
              ...row,
              value: (row.value as StatusRef[]).map((s) =>
                s === ref ? { ...s, name: current } : s,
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

  const groupMenu = (
    block: ConditionBlock,
    index: number,
    event: MouseEvent<HTMLElement>,
  ) => {
    const group = draftRef.current[block].conditions[index] as ConditionGroup;
    const setMatch = (match: Match) => {
      const conditions = [...draftRef.current[block].conditions];
      conditions[index] = { ...group, match };
      setConditions(block, conditions);
    };
    void openMenu(
      [
        { label: 'Any of…', run: () => setMatch('any') },
        { label: 'All of…', run: () => setMatch('all') },
        { separator: true },
        {
          label: 'Ungroup',
          run: () => {
            const conditions = [...draftRef.current[block].conditions];
            conditions.splice(index, 1, ...group.conditions);
            setConditions(block, conditions);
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

  const blockRows = (block: ConditionBlock) =>
    draft[block].conditions.map((condition, index) => {
      if (isGroup(condition)) {
        const open =
          pop?.kind === 'group' && pop.block === block && pop.index === index;
        return (
          <RuleGroupRowPresenter
            key={index}
            match={condition.match === 'any' ? 'Any of' : 'All of'}
            summary={groupSummary(condition)}
            open={open}
            onMatch={(event) => groupMenu(block, index, event)}
            onOpen={(event) => openPop({ kind: 'group', block, index }, event)}
            onRemove={() => setRow({ block, index }, null)}
            popover={
              open && (
                <Popover
                  anchor={floatAt}
                  label={condition.match === 'any' ? 'Any of' : 'All of'}
                  popoverRef={popRef}
                >
                  {condition.conditions.map((_, row) => {
                    const path = { block, index, row };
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
                      const conditions = [
                        ...draftRef.current[block].conditions,
                      ];
                      const group = conditions[index] as ConditionGroup;
                      conditions[index] = {
                        ...group,
                        conditions: [...group.conditions, freshRow(block)],
                      };
                      setConditions(block, conditions);
                    }}
                  />
                </Popover>
              )
            }
          />
        );
      }
      const path = { block, index };
      const open =
        pop?.kind === 'value' && pop.block === block && pop.index === index;
      return (
        <RuleConditionRowPresenter
          key={index}
          field={FIELDS[condition.field].label}
          op={OP_LABELS[condition.op]}
          value={valueView(path, open, (event) =>
            openPop({ kind: 'value', block, index }, event),
          )}
          onField={(event) => fieldMenu(path, event)}
          onOp={(event) => opMenu(path, event)}
          onRemove={() => setRow(path, null)}
          warnings={warningsFor(path)}
          popover={
            open && (
              <Popover
                anchor={floatAt}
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

  /** What happened, On issues where, or If: All / Any, its rows, + Add. */
  const blockSection = (block: ConditionBlock, title: string) => {
    const rows = draft[block].conditions;
    return (
      <RuleEditorSectionPresenter
        title={title}
        accessory={
          <Segmented
            label="Match"
            options={MATCHES}
            value={draft[block].match}
            onChange={(match) =>
              update({
                ...draftRef.current,
                [block]: { ...draftRef.current[block], match },
              })
            }
          />
        }
        addLabel="Add condition"
        onAdd={() =>
          setConditions(block, [
            ...draftRef.current[block].conditions,
            freshRow(block),
          ])
        }
        empty={
          rows.length > 0
            ? undefined
            : block === 'if' && isEventRule(draft)
              ? 'Any issue you’re involved in.'
              : draft.when.kind === 'summary'
                ? 'None: it runs at the time, on no issues.'
                : 'Nothing yet: the rule never matches.'
        }
      >
        {blockRows(block)}
      </RuleEditorSectionPresenter>
    );
  };

  // ── When ─────────────────────────────────────────────────────────────
  // Switching kind is deliberate: what the new kind can't keep is named
  // and confirmed first (docs/rules.md › UI: Rules).
  const [switching, setSwitching] = useState<{
    kind: WhenKind;
    drops: string[];
  } | null>(null);
  const switchTo = (kind: WhenKind) => {
    const { rule: next, drops } = switchWhen(draftRef.current, kind);
    // The same kind only settles a rule that had no When.
    if (kind === draftRef.current.when.kind) {
      if (draftRef.current.problem === NO_WHEN) update(next);
      return;
    }
    if (drops.length > 0) setSwitching({ kind, drops });
    else update(next);
  };
  const whenMenu = (event: MouseEvent<HTMLElement>) =>
    void openMenu(
      WHEN_KINDS.map((kind) => ({
        label: WHEN_CHOICES[kind].label,
        checked: draftRef.current.when.kind === kind,
        run: () => switchTo(kind),
      })),
      menuAt(event),
    );
  const slot = draft.when.kind === 'summary' ? draft.when : null;
  const setSlot = (change: { days?: number[]; at?: string }) => {
    const rule = draftRef.current;
    if (rule.when.kind !== 'summary') return;
    update({ ...rule, when: { ...rule.when, ...change } });
  };

  // ── Actions ──────────────────────────────────────────────────────────
  const setActions = (then: Action[], typing = false) =>
    update({ ...draftRef.current, then }, typing);

  const actionMenu = (
    event: MouseEvent<HTMLElement>,
    pick: (kind: ActionKind) => void,
  ) => {
    const entries: MenuEntry[] = [];
    for (const group of ACTION_GROUPS) {
      const kinds = group.kinds.filter(
        (kind) =>
          allowsAction(draftRef.current.when.kind, kind) &&
          // Ask the Assistant only once a model is set up.
          (kind !== 'assistant' || assistantReady()),
      );
      if (kinds.length === 0) continue;
      if (entries.length > 0) entries.push({ separator: true });
      entries.push({ header: group.title });
      for (const kind of kinds) {
        entries.push({
          label:
            kind === 'propose'
              ? `${ACTION_LABELS[kind]}…`
              : group.title === 'Jira'
                ? `${ACTION_LABELS[kind]} · asks first`
                : ACTION_LABELS[kind],
          run: () => pick(kind),
        });
      }
    }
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

  // Ask the Assistant: a change or state rule runs a recipe on each matched
  // issue, or a general one over a scope; a day or summary rule only
  // general ones (a summary's default scope: the issues it matched).
  const dayRule = draft.when.kind === 'day';
  const generalOnly = dayRule || draft.when.kind === 'summary';
  const recipeGroups = (picked: string) => {
    const option = (recipe: Recipe) => ({
      id: recipe.id,
      label: recipe.name,
      meta: targetLabel(recipe.target),
      checked: recipe.id === picked,
    });
    return [
      ...(generalOnly
        ? []
        : [
            {
              heading: 'On each issue',
              options: recipes.filter((r) => r.scope === 'issue').map(option),
            },
          ]),
      {
        heading: 'General',
        options: recipes.filter((r) => r.scope === 'general').map(option),
      },
    ];
  };
  // A rule's general recipe looks at the matched issues (not ones typed),
  // or the user's work, a sprint, a JQL search; a day rule has no issues.
  const scopeKinds: SegmentedOption<ScopeKind>[] = (
    dayRule
      ? (['myWork', 'sprint', 'jql'] as const)
      : (['issues', 'myWork', 'sprint', 'jql'] as const)
  ).map((value) => ({
    value,
    label: value === 'issues' ? 'Matched issues' : SCOPE_KINDS[value],
  }));
  const ruleScope = (
    kind: ScopeKind,
    from: WorkScope | undefined,
  ): WorkScope =>
    kind === 'issues'
      ? { kind: 'issues', keys: [] }
      : kind === 'jql'
        ? { kind: 'jql', jql: from?.kind === 'jql' ? from.jql : '' }
        : (scopeOf(kind, '') ?? { kind: 'myWork' });

  const actionRows = draft.then.map((action, index) => {
    const open = pop?.kind === 'action' && pop.index === index;
    const identity = ACTION_IDENTITY[action.do];
    const setAction = (next: Action, typing?: boolean) => {
      const then = [...draftRef.current.then];
      then[index] = next;
      setActions(then, typing);
    };
    const statusPicker = (action.do === 'transition' ||
      (action.do === 'propose' && action.kind === 'move')) && (
      <ValuePickerContainer
        label="Move to"
        groups={statusGroups(action.to ? [action.to] : [])}
        empty="No statuses yet; they’re loading from Jira."
        onToggle={(key) => {
          const to = statusFromKey(key);
          const next = to && !(action.to && isKey(action.to, key)) ? to : null;
          setAction({ ...action, to: next });
          noteReplacement(pickerStart.current, next ? [next] : []);
        }}
      />
    );
    // Propose: one kind; switching starts it afresh.
    const proposePicker = action.do === 'propose' && (
      <PickerListContainer
        label="Propose"
        groups={[
          {
            options: PROPOSE_KINDS.map((kind) => ({
              id: kind,
              label: PROPOSE_LABELS[kind],
              checked: kind === action.kind,
            })),
          },
        ]}
        onToggle={(id) => {
          const kind = PROPOSE_KINDS.find((k) => k === id);
          if (kind && kind !== action.kind) {
            setAction(
              kind === 'move'
                ? { do: 'propose', kind, to: null }
                : kind === 'setField'
                  ? { do: 'propose', kind, field: '', value: '' }
                  : { do: 'propose', kind },
            );
          }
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
            if (kind !== action.do) {
              setAction(defaultAction(kind, draftRef.current.when.kind));
            }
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
              anchor={floatAt}
              label={ACTION_LABELS[action.do]}
              popoverRef={popRef}
              footer={replacementFooter || undefined}
            >
              <RuleActionSettingsPresenter
                action={action}
                onChange={setAction}
                placeholders={PLACEHOLDERS[draft.when.kind]
                  .map((name) => `{${name}}`)
                  .join(' ')}
                statusPicker={statusPicker}
                proposePicker={proposePicker}
                recipePicker={
                  action.do === 'assistant' && (
                    <PickerListContainer
                      label="Recipe"
                      groups={recipeGroups(action.recipeId)}
                      onToggle={(id) => {
                        const recipe = recipes.find((r) => r.id === id);
                        if (!recipe) return;
                        const general = recipe.scope === 'general';
                        setAction({
                          do: 'assistant',
                          recipeId: recipe.id,
                          recipeName: recipe.name,
                          ...(general
                            ? {
                                scope:
                                  action.scope ??
                                  (dayRule
                                    ? { kind: 'myWork' }
                                    : { kind: 'issues', keys: [] }),
                              }
                            : {}),
                        });
                      }}
                    />
                  )
                }
                noRecipes={
                  action.do === 'assistant' &&
                  recipeGroups(action.recipeId).every(
                    (g) => g.options.length === 0,
                  )
                }
                onAddRecipe={() => void runCommand('nav.recipes', undefined)}
                onScopeChange={(kind) =>
                  action.do === 'assistant' &&
                  setAction({ ...action, scope: ruleScope(kind, action.scope) })
                }
                scopes={
                  action.do === 'assistant' && action.scope
                    ? scopeKinds
                    : undefined
                }
              />
            </Popover>
          )
        }
      />
    );
  });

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
          label={WHEN_CHOICES[draft.when.kind].label}
          description={WHEN_CHOICES[draft.when.kind].description}
          open={false}
          onOpen={whenMenu}
          slot={slot}
          onDayToggle={(day) =>
            slot &&
            setSlot({
              days: slot.days.includes(day)
                ? slot.days.filter((d) => d !== day)
                : [...slot.days, day].sort(),
            })
          }
          onTimeChange={(at) => /^\d{2}:\d{2}$/.test(at) && setSlot({ at })}
        />
      </RuleEditorSectionPresenter>
      {isEventRule(draft) && blockSection('event', 'What happened')}
      {blockSection('if', isEventRule(draft) ? 'On issues where' : 'If')}
      <RuleEditorSectionPresenter
        title="Then"
        addLabel="Add action"
        onAdd={(event) =>
          actionMenu(event, (kind) =>
            setActions([
              ...draftRef.current.then,
              defaultAction(kind, draftRef.current.when.kind),
            ]),
          )
        }
      >
        {actionRows}
      </RuleEditorSectionPresenter>
      {canStop(draft.when.kind) && (
        <RuleEditorSectionPresenter title="Options">
          <RuleOptionsPresenter
            options={draft.options}
            onChange={(options) => update({ ...draftRef.current, options })}
          />
        </RuleEditorSectionPresenter>
      )}
      <RuleHeadsUpContainer
        draft={draft}
        all={all}
        onStopOthers={() =>
          update({
            ...draftRef.current,
            options: { ...draftRef.current.options, stopOnMatch: true },
          })
        }
      />
      {switching && (
        <ConfirmPresenter
          title={`Switch to “${WHEN_CHOICES[switching.kind].label}”?`}
          detail={`Switching drops: ${switching.drops.join(', ')}.`}
          confirmLabel="Switch"
          onConfirm={() => {
            update(switchWhen(draftRef.current, switching.kind).rule);
            setSwitching(null);
          }}
          onCancel={() => setSwitching(null)}
        />
      )}
    </>
  );

  return body;
}
