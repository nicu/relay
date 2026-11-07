import { normalizeRule } from '../../shared/rules/normalize';
import { STANDUP_SUBJECT } from '../../shared/standup';
import type { Action, Rule } from '../../shared/rules/model';
import type {
  Level,
  RuleRunEntry,
  RunLogEntry,
  RunResult,
} from '../../shared/rules/run';
import { rowsOf, transaction, type Database } from './database';

export interface EventLevel {
  eventId: string;
  level: Level;
  ruleIds: string[];
}

export interface RuleMatch {
  ruleId: string;
  subject: string;
  since: number;
  active: boolean;
  /** A summary rule's slot: the issues it matched. */
  keys?: string[];
}

export interface RuleHit {
  ruleId: string;
  subject: string;
  eventId: string | null;
  at: number;
}

/**
 * An Ask the Assistant item's draft: the conversation it waits in. Stored
 * with the action (the `action` column's JSON, under `review`).
 */
export interface AskReview {
  conversationId: string;
  /** The answer holding the draft. */
  messageId?: string;
  /** A general conversation's row title ("My work"); an issue's is the issue. */
  title?: string;
  /** The run failed: why, in words for the user. */
  error?: string;
  /** A skill that reads code found no branch or commit for the issue. */
  noChange?: boolean;
  /** The answer is a note to read, not a draft: only Done clears it. */
  note?: boolean;
}

export interface RuleAsk {
  id: string;
  ruleId: string;
  /** Empty for a general conversation's review. */
  issueKey: string;
  action: Action;
  /** Set on Ask the Assistant items. */
  review?: AskReview;
  createdAt: number;
  resolvedAt: number | null;
}

export interface RulesRepository {
  /** Every rule, in list order. */
  list(): Rule[];
  /** Replaces the whole list (order included) in one transaction. */
  replaceAll(rules: Rule[]): void;
  save(rule: Rule): void;
  remove(id: string): void;
  isEmpty(): boolean;

  levels(): Map<string, EventLevel>;
  setLevels(levels: EventLevel[], at: number): void;
  /** Stored Inbox events with no level yet (stored before rules, or missed). */
  undecided(): Set<string>;
  /** Forgets these events' levels (they read as hidden until decided again). */
  removeLevels(eventIds: string[]): void;

  matches(): RuleMatch[];
  /** The matches holding now (`active`), in `matches` order. */
  activeMatches(): RuleMatch[];
  /** Records which subjects a state rule holds for now; returns the newly holding ones. */
  syncMatches(ruleId: string, subjects: string[], now: number): string[];
  /**
   * A summary rule's slot: its one item lists `keys` (none: no item),
   * replacing whatever the rule held before.
   */
  syncSummary(ruleId: string, slot: string, keys: string[], now: number): void;
  /**
   * A standup rule's slot: its item, the day's standup (`standup:<date>`).
   * The slot's `syncSummary` already ended the rule's earlier ones.
   */
  holdStandup(ruleId: string, date: string, now: number): void;
  forgetMatches(ruleId: string): void;

  logRun(result: RunResult): number;
  runs(limit: number): RunLogEntry[];
  /** The newest applied runs this rule matched in, newest first. */
  ruleRuns(ruleId: string, limit: number): RuleRunEntry[];
  addHits(hits: RuleHit[], runId: number): void;

  asks(): RuleAsk[];
  /** The asks still waiting (not resolved), oldest first. */
  openAsks(): RuleAsk[];
  /** One ask, resolved or not. */
  ask(id: string): RuleAsk | null;
  addAsk(ask: RuleAsk): void;
  resolveAsk(id: string, at: number): void;
  /** Waits again (an approval undone). */
  reopenAsk(id: string): void;
  /**
   * Open review asks whose draft was dealt with: posted, saved or discarded
   * (its message's draft is no longer waiting), or its conversation deleted.
   */
  settledReviews(): string[];

  /** Drops logs older than `before`. */
  prune(before: number): void;
  /** Forgets state rules' matches: their Inbox items (Clear data › Inbox). */
  clearMatches(): void;
  clear(): void;
}

interface AskRow {
  id: string;
  rule_id: string;
  issue_key: string;
  action: string;
  created_at: number;
  resolved_at: number | null;
}

interface MatchRow {
  rule_id: string;
  subject: string;
  since: number;
  active: number;
  keys: string | null;
}

interface RunRow {
  id: number;
  at: number;
  trigger: string;
  source: string;
  dry_run: number;
  summary: string;
}

/** A rule as stored: coherent with its When, whoever wrote it (normalize.ts). */
const body = (rule: Rule) => JSON.stringify(normalizeRule(rule) ?? rule);

export function createRulesRepository(db: Database): RulesRepository {
  const selectRules = db.prepare('SELECT body FROM rules ORDER BY position');
  const upsertRule = db.prepare(
    `INSERT INTO rules (id, position, body, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`,
  );
  const insertRule = db.prepare(
    'INSERT INTO rules (id, position, body, updated_at) VALUES (?, ?, ?, ?)',
  );
  const maxPosition = db.prepare(
    'SELECT COALESCE(MAX(position), -1) AS max FROM rules',
  );
  const deleteRule = db.prepare('DELETE FROM rules WHERE id = ?');

  const selectLevels = db.prepare('SELECT * FROM event_levels');
  const selectUndecided = db.prepare(
    `SELECT e.id FROM inbox_events e
       LEFT JOIN event_levels l ON l.event_id = e.id
      WHERE l.event_id IS NULL`,
  );
  const deleteLevel = db.prepare('DELETE FROM event_levels WHERE event_id = ?');
  const upsertLevel = db.prepare(
    `INSERT INTO event_levels (event_id, level, rule_ids, decided_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (event_id) DO UPDATE SET level = excluded.level,
       rule_ids = excluded.rule_ids, decided_at = excluded.decided_at`,
  );

  const selectMatches = db.prepare('SELECT * FROM rule_matches');
  const selectActiveMatches = db.prepare(
    'SELECT * FROM rule_matches WHERE active = 1',
  );
  const selectRuleMatches = db.prepare(
    'SELECT * FROM rule_matches WHERE rule_id = ?',
  );
  const upsertMatch = db.prepare(
    `INSERT INTO rule_matches (rule_id, subject, since, active, seen_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (rule_id, subject) DO UPDATE SET since = excluded.since,
       active = excluded.active, seen_at = excluded.seen_at`,
  );
  const deleteMatches = db.prepare(
    'DELETE FROM rule_matches WHERE rule_id = ?',
  );
  const insertSummary = db.prepare(
    `INSERT INTO rule_matches (rule_id, subject, since, active, seen_at, keys) VALUES (?, ?, ?, 1, ?, ?)
     ON CONFLICT (rule_id, subject) DO UPDATE SET active = 1,
       seen_at = excluded.seen_at, keys = excluded.keys`,
  );
  const endMatches = db.prepare(
    'UPDATE rule_matches SET active = 0, seen_at = ? WHERE rule_id = ? AND active = 1',
  );

  const insertRun = db.prepare(
    `INSERT INTO rule_runs (at, trigger, source, dry_run, summary, result)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const selectRuns = db.prepare(
    'SELECT id, at, trigger, source, dry_run, summary FROM rule_runs ORDER BY id DESC LIMIT ?',
  );
  // A run's result names each rule that matched by its id.
  const selectRuleRuns = db.prepare(
    `SELECT id, at, trigger, source, dry_run, result FROM rule_runs
     WHERE dry_run = 0 AND instr(result, ?) > 0 ORDER BY id DESC LIMIT ?`,
  );
  const insertHit = db.prepare(
    'INSERT INTO rule_hits (rule_id, subject, event_id, at, run_id) VALUES (?, ?, ?, ?, ?)',
  );

  const selectAsks = db.prepare('SELECT * FROM rule_asks ORDER BY created_at');
  const selectOpenAsks = db.prepare(
    'SELECT * FROM rule_asks WHERE resolved_at IS NULL ORDER BY created_at',
  );
  const selectAsk = db.prepare('SELECT * FROM rule_asks WHERE id = ?');
  const insertAsk = db.prepare(
    `INSERT INTO rule_asks (id, rule_id, issue_key, action, created_at, resolved_at)
     VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
  );
  const resolve = db.prepare(
    'UPDATE rule_asks SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL',
  );
  const reopen = db.prepare(
    'UPDATE rule_asks SET resolved_at = NULL WHERE id = ?',
  );
  // The Assistant's tables (0022_conversations.sql), read only. A JSON
  // value is truthy as in JS: not null, false, 0 or ''.
  const truthy = (path: string) =>
    `COALESCE(json_extract(a.action, '$.review.${path}'), 0) NOT IN (0, '')`;
  const selectSettled = db.prepare(
    `SELECT a.id FROM rule_asks a
       LEFT JOIN conversations c
         ON c.id = json_extract(a.action, '$.review.conversationId')
       LEFT JOIN conversation_messages m
         ON m.id = json_extract(a.action, '$.review.messageId')
      WHERE a.resolved_at IS NULL
        AND json_type(a.action, '$.review') = 'object'
        AND (c.id IS NULL
          -- A failed run or a note has no draft: only Done or deleting
          -- clears it. Not written yet, or no draft: still waiting.
          OR (NOT ${truthy('error')} AND NOT ${truthy('note')}
            AND ${truthy('messageId')}
            AND m.draft IS NOT NULL AND m.draft <> ''
            AND json_extract(m.draft, '$.state') IS NOT 'draft'))
      ORDER BY a.created_at`,
  );

  const toAsk = (row: AskRow): RuleAsk => {
    const { review, ...action } = JSON.parse(row.action) as Action & {
      review?: AskReview;
    };
    return {
      id: row.id,
      ruleId: row.rule_id,
      issueKey: row.issue_key,
      action: action as Action,
      ...(review ? { review } : {}),
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
    };
  };
  const readAsks = (): RuleAsk[] => rowsOf<AskRow>(selectAsks.all()).map(toAsk);

  const toMatch = (row: MatchRow): RuleMatch => ({
    ruleId: row.rule_id,
    subject: row.subject,
    since: row.since,
    active: row.active === 1,
    ...(row.keys ? { keys: JSON.parse(row.keys) as string[] } : {}),
  });

  return {
    list() {
      return (selectRules.all() as { body: string }[])
        .map((row) => normalizeRule(JSON.parse(row.body)))
        .filter((rule): rule is Rule => rule !== null);
    },
    replaceAll(rules) {
      const now = Date.now();
      transaction(db, () => {
        db.exec('DELETE FROM rules');
        rules.forEach((rule, index) =>
          insertRule.run(rule.id, index, body(rule), now),
        );
      });
    },
    save(rule) {
      const { max } = maxPosition.get() as { max: number };
      upsertRule.run(rule.id, max + 1, body(rule), Date.now());
    },
    remove(id) {
      deleteRule.run(id);
      deleteMatches.run(id);
    },
    isEmpty() {
      return (maxPosition.get() as { max: number }).max < 0;
    },

    levels() {
      const rows = selectLevels.all() as {
        event_id: string;
        level: string;
        rule_ids: string;
      }[];
      return new Map(
        rows.map((row) => [
          row.event_id,
          {
            eventId: row.event_id,
            level:
              row.level === 'needs_me' || row.level === 'clears'
                ? row.level
                : 'hidden',
            ruleIds: JSON.parse(row.rule_ids) as string[],
          },
        ]),
      );
    },
    setLevels(levels, at) {
      transaction(db, () => {
        for (const level of levels) {
          upsertLevel.run(
            level.eventId,
            level.level,
            JSON.stringify(level.ruleIds),
            at,
          );
        }
      });
    },
    undecided() {
      return new Set(
        rowsOf<{ id: string }>(selectUndecided.all()).map((row) => row.id),
      );
    },
    removeLevels(eventIds) {
      transaction(db, () => {
        for (const id of eventIds) deleteLevel.run(id);
      });
    },

    matches() {
      return rowsOf<MatchRow>(selectMatches.all()).map(toMatch);
    },
    activeMatches() {
      return rowsOf<MatchRow>(selectActiveMatches.all()).map(toMatch);
    },
    syncSummary(ruleId, slot, keys, now) {
      transaction(db, () => {
        endMatches.run(now, ruleId);
        if (keys.length > 0) {
          insertSummary.run(ruleId, slot, now, now, JSON.stringify(keys));
        }
      });
    },
    holdStandup(ruleId, date, now) {
      upsertMatch.run(ruleId, `${STANDUP_SUBJECT}${date}`, now, 1, now);
    },
    syncMatches(ruleId, subjects, now) {
      const holding = new Set(subjects);
      const before = new Map(
        (
          selectRuleMatches.all(ruleId) as {
            subject: string;
            since: number;
            active: number;
          }[]
        ).map((row) => [row.subject, row]),
      );
      const started: string[] = [];
      transaction(db, () => {
        for (const subject of holding) {
          const row = before.get(subject);
          if (row?.active === 1) {
            upsertMatch.run(ruleId, subject, row.since, 1, now);
          } else {
            upsertMatch.run(ruleId, subject, now, 1, now);
            started.push(subject);
          }
        }
        for (const [subject, row] of before) {
          if (!holding.has(subject) && row.active === 1) {
            upsertMatch.run(ruleId, subject, row.since, 0, now);
          }
        }
      });
      return started;
    },
    forgetMatches(ruleId) {
      deleteMatches.run(ruleId);
    },

    logRun(result) {
      const info = insertRun.run(
        result.at,
        result.trigger,
        result.source,
        result.dryRun ? 1 : 0,
        JSON.stringify(result.summary),
        JSON.stringify(result),
      );
      return Number(info.lastInsertRowid);
    },
    runs(limit) {
      return rowsOf<RunRow>(selectRuns.all(limit)).map((row) => ({
        id: row.id,
        at: row.at,
        trigger: row.trigger,
        source: row.source,
        dryRun: row.dry_run === 1,
        summary: JSON.parse(row.summary) as RunLogEntry['summary'],
      }));
    },
    ruleRuns(ruleId, limit) {
      const rows = rowsOf<Omit<RunRow, 'summary'> & { result: string }>(
        selectRuleRuns.all(`"ruleId":${JSON.stringify(ruleId)}`, limit),
      );
      return rows.map((row) => {
        const result = JSON.parse(row.result) as RunResult;
        return {
          id: row.id,
          at: row.at,
          trigger: row.trigger,
          source: row.source,
          dryRun: row.dry_run === 1,
          matches: result.subjects.flatMap((subject) =>
            subject.rules
              .filter((outcome) => outcome.ruleId === ruleId)
              .map((outcome) => ({
                subject: subject.subject,
                title: subject.title,
                ...(subject.level ? { level: subject.level } : {}),
                outcome,
              })),
          ),
        };
      });
    },
    addHits(hits, runId) {
      transaction(db, () => {
        for (const hit of hits) {
          insertHit.run(hit.ruleId, hit.subject, hit.eventId, hit.at, runId);
        }
      });
    },

    asks: readAsks,
    openAsks() {
      return rowsOf<AskRow>(selectOpenAsks.all()).map(toAsk);
    },
    ask(id) {
      const row = selectAsk.get(id) as AskRow | undefined;
      return row ? toAsk(row) : null;
    },
    addAsk(ask) {
      insertAsk.run(
        ask.id,
        ask.ruleId,
        ask.issueKey,
        JSON.stringify(
          ask.review ? { ...ask.action, review: ask.review } : ask.action,
        ),
        ask.createdAt,
        ask.resolvedAt,
      );
    },
    resolveAsk(id, at) {
      resolve.run(at, id);
    },
    reopenAsk(id) {
      reopen.run(id);
    },
    settledReviews() {
      return rowsOf<{ id: string }>(selectSettled.all()).map((row) => row.id);
    },

    clearMatches() {
      db.exec('DELETE FROM rule_matches');
    },
    prune(before) {
      transaction(db, () => {
        db.prepare('DELETE FROM rule_runs WHERE at < ?').run(before);
        db.prepare('DELETE FROM rule_hits WHERE at < ?').run(before);
        db.prepare(
          'DELETE FROM rule_asks WHERE resolved_at IS NOT NULL AND resolved_at < ?',
        ).run(before);
        db.prepare(
          'DELETE FROM rule_matches WHERE active = 0 AND seen_at < ?',
        ).run(before);
      });
    },
    clear() {
      // Rules themselves are the user's: they survive a disconnect.
      transaction(db, () => {
        db.exec('DELETE FROM event_levels');
        db.exec('DELETE FROM rule_matches');
        db.exec('DELETE FROM rule_runs');
        db.exec('DELETE FROM rule_hits');
        db.exec('DELETE FROM rule_asks');
      });
    },
  };
}
