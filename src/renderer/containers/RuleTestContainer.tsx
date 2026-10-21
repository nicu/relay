import { useMemo, useRef, useState } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import type { RuleExample, TestChange } from '../../shared/rules/check';
import {
  CHANGE_LABELS,
  FIELDS,
  LINK_RELATIONS,
  ME,
  isGroup,
  type ChangeKind,
  type ConditionRow,
  type Rule,
  type StatusRef,
  type UserRef,
} from '../../shared/rules/model';
import { userName } from '../../shared/rules/text';
import { useProjectStatuses } from '../data/useProjectStatuses';
import { useRuleTest } from '../data/useRuleCheck';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { useDismiss } from '../hooks/useDismiss';
import { useIssueCandidates } from '../hooks/useIssueCandidates';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import type { NewIssuePick } from '../presenters/NewIssuePresenter';
import { RuleTestPresenter } from '../presenters/RuleTestPresenter';
import { Popover } from '../primitives';
import { outcomeViews, verdictView } from '../view/ruleOutcomes';
import {
  isStatusKey,
  statusChoices,
  statusFromKey,
  statusGroups,
} from '../view/ruleStatuses';
import { ValuePickerContainer } from './ValuePickerContainer';

type TestedKind = Exclude<ChangeKind, 'any'>;

/** The issue tested: a stored one, or the made-up example issue (null). */
interface TestIssue {
  key: string;
  summary: string;
}

interface TestForm {
  issue: TestIssue | null;
  kind: TestedKind;
  statusFrom?: StatusRef;
  statusTo?: StatusRef;
  /** Who made it; absent: someone else. */
  by?: UserRef;
  field: string;
  /** Link moves: the link as the issue reads it; absent: none named. */
  linkRelation?: string;
}

const EXAMPLE_ISSUE = 'Example issue';

/** The draft's What happened rows, groups opened. */
const eventRows = (rule: Rule): ConditionRow[] =>
  rule.event.conditions.flatMap((c) => (isGroup(c) ? c.conditions : [c]));

/** A change the draft would see: its own kind, statuses, field and person. */
function initialForm(draft: Rule, examples: RuleExample[]): TestForm {
  const rows = eventRows(draft).filter((row) => row.op === 'is');
  const first = <T,>(field: string) => {
    const row = rows.find((r) => r.field === field);
    return Array.isArray(row?.value) ? (row.value[0] as T) : undefined;
  };
  const kinds = (rows.find((r) => r.field === 'change')?.value ??
    []) as ChangeKind[];
  const real = examples.find((e) => e.issueKey && !e.madeUp);
  return {
    issue: real?.issueKey
      ? { key: real.issueKey, summary: real.issueTitle ?? '' }
      : null,
    kind: kinds.find((k): k is TestedKind => k !== 'any') ?? 'status',
    statusFrom: first<StatusRef>('statusFrom'),
    statusTo: first<StatusRef>('statusTo'),
    by: first<UserRef>('changedBy'),
    field: first<string>('field') ?? '',
    linkRelation: first<string>('linkRelation'),
  };
}

/**
 * Test a change… (`rules.test`): one change, picked here, against every
 * rule with the open draft in its place (`rules.testChange`). It answers
 * "why didn't this reach Inbox?".
 */
export function RuleTestContainer({
  draft,
  replaces,
  all,
  examples,
  onClose,
}: {
  draft: Rule;
  /** The saved rule the draft edits; absent: a new rule, first. */
  replaces?: string;
  all: RuleEntry[];
  /** The check's examples: the first real issue starts the form. */
  examples: RuleExample[];
  onClose: () => void;
}) {
  const [form, setForm] = useState(() => initialForm(draft, examples));
  const set = (change: Partial<TestForm>) =>
    setForm((current) => ({ ...current, ...change }));

  const statuses = useProjectStatuses();
  const choices = useMemo(
    () => statusChoices(statuses.data ?? []),
    [statuses.data],
  );
  const candidates = useIssueCandidates();
  const linkFor = useIssueLinks();
  const issueMenu = useMenuButton();
  const kindMenu = useMenuButton();
  const byMenu = useMenuButton();
  const linkMenu = useMenuButton();

  // ── Status from / to: the rule editor's status picker ─────────────────
  type StatusPick = 'statusFrom' | 'statusTo';
  const [pick, setPick] = useState<StatusPick | null>(null);
  const fromRef = useRef<HTMLButtonElement>(null);
  const toRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLElement | null>(null);
  anchorRef.current = pick === 'statusFrom' ? fromRef.current : toRef.current;
  useDismiss(pick !== null, [popRef, anchorRef], (reason) => {
    setPick(null);
    if (reason === 'escape') anchorRef.current?.focus();
  });
  const togglePick = (which: StatusPick) =>
    setPick((open) => (open === which ? null : which));

  const picker = pick && anchorRef.current && (
    <Popover
      anchor={{ element: anchorRef.current }}
      label={FIELDS[pick].label}
      popoverRef={popRef}
    >
      <ValuePickerContainer
        label={FIELDS[pick].label}
        groups={statusGroups(choices, form[pick] ? [form[pick]] : [])}
        empty={
          statuses.status === 'loading'
            ? 'Loading statuses…'
            : 'No statuses yet; they’re loading from Jira.'
        }
        onToggle={(key) => {
          const current = form[pick];
          const next = statusFromKey(choices, key);
          set({
            [pick]:
              next && !(current && isStatusKey(choices, current, key))
                ? next
                : undefined,
          });
          setPick(null);
        }}
      />
    </Popover>
  );

  // ── Menus ─────────────────────────────────────────────────────────────
  const pickIssue = (issue: TestIssue | null) => set({ issue });
  const openIssueMenu = () =>
    void issueMenu.show(
      [
        {
          label: EXAMPLE_ISSUE,
          checked: form.issue === null,
          run: () => pickIssue(null),
        },
        { separator: true },
        ...candidates.issues.map((issue) =>
          candidates.row(issue, pickIssue, issue.key === form.issue?.key),
        ),
      ],
      candidates.options(pickIssue),
    );

  const openKindMenu = () =>
    void kindMenu.show(
      (Object.keys(CHANGE_LABELS) as ChangeKind[])
        .filter((kind): kind is TestedKind => kind !== 'any')
        .map((kind) => ({
          label: CHANGE_LABELS[kind],
          checked: kind === form.kind,
          run: () => set({ kind }),
        })),
    );

  // People: me, and whoever the rules name.
  const people = useMemo(() => {
    const seen = new Map<string, UserRef>();
    for (const entry of [{ rule: draft }, ...all]) {
      for (const row of eventRows(entry.rule)) {
        if (FIELDS[row.field].kind !== 'user' || !Array.isArray(row.value)) {
          continue;
        }
        for (const user of row.value as UserRef[]) {
          if (user.id !== ME.id) seen.set(user.id, user);
        }
      }
    }
    return [...seen.values()];
  }, [draft, all]);
  const openByMenu = () =>
    void byMenu.show([
      {
        label: 'Someone else',
        checked: !form.by,
        run: () => set({ by: undefined }),
      },
      {
        label: userName(ME),
        checked: form.by?.id === ME.id,
        run: () => set({ by: ME }),
      },
      ...(people.length > 0 ? [{ separator: true } as MenuEntry] : []),
      ...people.map((user) => ({
        label: userName(user),
        checked: form.by?.id === user.id,
        run: () => set({ by: user }),
      })),
    ]);

  const relations = [
    ...LINK_RELATIONS,
    ...(form.linkRelation && !LINK_RELATIONS.includes(form.linkRelation)
      ? [form.linkRelation]
      : []),
  ];
  const openLinkMenu = () =>
    void linkMenu.show([
      {
        label: 'Any link',
        checked: !form.linkRelation,
        run: () => set({ linkRelation: undefined }),
      },
      { separator: true },
      ...relations.map((relation) => ({
        label: relation,
        checked: form.linkRelation === relation,
        run: () => set({ linkRelation: relation }),
      })),
    ]);

  const picks: NewIssuePick[] = [
    {
      label: 'Issue',
      value: form.issue
        ? `${form.issue.key} · ${form.issue.summary}`
        : EXAMPLE_ISSUE,
      open: issueMenu.open,
      buttonRef: issueMenu.buttonRef,
      onOpen: openIssueMenu,
    },
    {
      label: 'Change',
      value: CHANGE_LABELS[form.kind],
      open: kindMenu.open,
      buttonRef: kindMenu.buttonRef,
      onOpen: openKindMenu,
    },
    ...(form.kind === 'status'
      ? [
          {
            label: 'From',
            value: form.statusFrom?.name ?? 'Any status',
            open: pick === 'statusFrom',
            buttonRef: fromRef,
            onOpen: () => togglePick('statusFrom'),
          },
          {
            label: 'To',
            value: form.statusTo?.name ?? 'Pick a status',
            open: pick === 'statusTo',
            buttonRef: toRef,
            onOpen: () => togglePick('statusTo'),
          },
        ]
      : []),
    ...(form.kind === 'link'
      ? [
          {
            label: 'Link',
            value: form.linkRelation ?? 'Any link',
            open: linkMenu.open,
            buttonRef: linkMenu.buttonRef,
            onOpen: openLinkMenu,
          },
        ]
      : []),
    {
      label: 'Changed by',
      value: form.by ? userName(form.by) : 'Someone else',
      open: byMenu.open,
      buttonRef: byMenu.buttonRef,
      onOpen: openByMenu,
    },
  ];

  // ── The test ──────────────────────────────────────────────────────────
  const incomplete =
    form.kind === 'status' && !form.statusTo
      ? 'Pick the status it moved to.'
      : form.kind === 'field' && !form.field.trim()
        ? 'Name the field that changed.'
        : undefined;
  const change: TestChange | null = incomplete
    ? null
    : {
        issueKey: form.issue?.key,
        kind: form.kind,
        ...(form.kind === 'status'
          ? { statusFrom: form.statusFrom, statusTo: form.statusTo }
          : {}),
        ...(form.kind === 'field' ? { field: form.field.trim() } : {}),
        ...(form.kind === 'link' && form.linkRelation
          ? { linkRelation: form.linkRelation }
          : {}),
        by: form.by,
      };
  const result = useRuleTest(change, draft, replaces);
  const phase = useLoaderVisible(!!change && result.status === 'loading');
  const verdict = change ? result.data : undefined;

  const stops = (ruleId: string) =>
    (ruleId === draft.id
      ? draft
      : all.find((entry) => entry.rule.id === ruleId)?.rule
    )?.options.stopOnMatch ?? false;

  return (
    <RuleTestPresenter
      picks={picks}
      field={
        form.kind === 'field'
          ? { value: form.field, onChange: (field) => set({ field }) }
          : undefined
      }
      picker={picker || undefined}
      incomplete={incomplete}
      loading={phase === 'loader'}
      error={change ? result.error : undefined}
      verdict={verdict && verdictView(verdict, 'test')}
      keyLink={
        verdict?.issueKey && form.issue ? linkFor(verdict.issueKey) : undefined
      }
      outcomes={verdict ? outcomeViews(verdict.outcomes, stops) : []}
      onClose={onClose}
    />
  );
}
