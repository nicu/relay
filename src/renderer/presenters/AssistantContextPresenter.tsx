import type { ReactNode } from 'react';
import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  Avatar,
  HeaderBar,
  PropChip,
  RailHint,
  RailItem,
  RailSection,
  RuleSentence,
  RuleToken,
  StatePill,
  Swatch,
  Text,
  ToolButton,
} from '../primitives';
import type { RuleToken as RuleTokenView } from '../../shared/rules/text';
import type { FieldStateView } from '../view/assistantPageShape';
import styles from './AssistantContextPresenter.module.css';

/** What the context column is about, as its toolbar row says it. */
export interface ContextScopeView {
  /** `PAY-12`, `My work · This week`, `nothing picked yet`. */
  label: string;
  /** An issue key: drawn mono. */
  isKey?: boolean;
}

/**
 * The context column's header, `Context`, then its toolbar row: the scope
 * on the left; Open (the issue, the epic, My work) on the right.
 */
export function AssistantContextHeaderPresenter({
  scope,
  onOpen,
  openLabel,
}: {
  scope: ContextScopeView;
  /** None while there's nothing to open (a new chat, nothing picked). */
  onOpen?: () => void;
  /** Its tooltip ("Open PAY-12"). */
  openLabel?: string;
}) {
  return (
    <>
      <HeaderBar dense>
        <Text variant="windowTitle">Context</Text>
      </HeaderBar>
      <HeaderBar
        toolbar
        actions={
          <>
            <ToolButton
              size="header"
              icon="arrow-up-right"
              label={openLabel ?? 'Open'}
              disabled={!onOpen}
              onClick={onOpen}
            />
          </>
        }
      >
        <Text variant={scope.isKey ? 'issueKey' : 'age'} truncate>
          {scope.label}
        </Text>
      </HeaderBar>
    </>
  );
}

/** The issue an issue chat is about, as its card draws it. */
export interface ContextIssueView {
  status: StatusKind;
  statusName: string;
  summary: string;
  assignee?: { name: string; avatarUrl?: string };
  fixVersions: string[];
}

/**
 * An issue chat's issue (its key is the toolbar's): its summary, then
 * status, assignee and fix versions as chips.
 */
export function ContextIssueCardPresenter({
  issue,
}: {
  issue: ContextIssueView;
}) {
  return (
    <RailSection label="Issue">
      <div className={styles.card}>
        <Text variant="heading">{issue.summary}</Text>
        <span className={styles.chips}>
          <PropChip dot={{ status: issue.status }} title="Status">
            {issue.statusName}
          </PropChip>
          {issue.assignee && (
            <PropChip
              title="Assignee"
              avatar={
                <Avatar
                  name={issue.assignee.name}
                  src={issue.assignee.avatarUrl}
                  size="xs"
                />
              }
            >
              {issue.assignee.name}
            </PropChip>
          )}
          {issue.fixVersions.map((version) => (
            <PropChip key={version} title="Fix version">
              {version}
            </PropChip>
          ))}
        </span>
      </div>
    </RailSection>
  );
}

/** A rule chat's rule (the Rules page's ✦ Assistant): as its row reads it. */
export interface ContextRuleView {
  name: string;
  tokens: RuleTokenView[];
  enabled: boolean;
  /** "Last matched 2h ago", or that it hasn't in the runs kept. */
  lastMatched: string;
}

/** A rule chat's rule: its name, its sentence, On or Off, when it last matched. */
export function ContextRuleCardPresenter({ rule }: { rule: ContextRuleView }) {
  return (
    <RailSection label="Rule">
      <div className={styles.card}>
        <Text variant="heading">{rule.name}</Text>
        <RuleSentence dim={!rule.enabled}>
          {rule.tokens.map((token, index) => (
            <RuleToken key={index} kind={token.kind}>
              {token.text}
            </RuleToken>
          ))}
        </RuleSentence>
        <span className={styles.chips}>
          <PropChip title="State">{rule.enabled ? 'On' : 'Off'}</PropChip>
          <Text variant="age">{rule.lastMatched}</Text>
        </span>
      </div>
    </RailSection>
  );
}

/**
 * A section of rows (a `RailListContainer`): Fields, Used in this chat,
 * Mentioned, Epics, Recently open; a quiet note under them.
 */
export function ContextListPresenter({
  title,
  count,
  list,
  hint,
}: {
  title: string;
  count?: number;
  list: ReactNode;
  hint?: string;
}) {
  return (
    <RailSection title={title} count={count}>
      {list}
      {hint && (
        <RailHint>
          <Text variant="meta">{hint}</Text>
        </RailHint>
      )}
    </RailSection>
  );
}

/**
 * A text field's line: its name, then `has text`, `Andrei · 2d`, `empty`,
 * or a `✦ Suggestion` tag while one waits for review.
 */
export function FieldStateRowPresenter({
  field,
  focused,
}: {
  field: FieldStateView;
  focused?: boolean;
}) {
  return (
    <RailItem
      label={field.name}
      meta={field.note}
      pill={
        field.state === 'suggestion' && (
          <StatePill tone="sel" icon="sparkle">
            Suggestion
          </StatePill>
        )
      }
      interactive
      focused={focused}
    />
  );
}

/** An epic and how far along it is ("11%", "—" while unknown). */
export function EpicProgressRowPresenter({
  name,
  tone,
  progress,
  focused,
}: {
  name: string;
  tone: EpicTone;
  progress: string;
  focused?: boolean;
}) {
  return (
    <RailItem
      lead={<Swatch tone={tone} />}
      label={name}
      meta={progress}
      metaMono
      interactive
      focused={focused}
    />
  );
}
