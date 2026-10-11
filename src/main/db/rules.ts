import { normalizeRule } from '../../shared/rules/normalize';
import type { Action, Rule } from '../../shared/rules/model';
import type { Level, RunLogEntry, RunResult } from '../../shared/rules/run';
import { transaction, type Database } from './database';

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
}

export interface RuleHit {
  ruleId: string;
  subject: string;
  eventId: string | null;
  at: number;
}

export interface RuleAsk {
  id: string;
  ruleId: string;
  issueKey: string;
  action: Action;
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

  matches(): RuleMatch[];
  /** Records which subjects a state rule holds for now; returns the newly holding ones. */
  syncMatches(ruleId: string, subjects: string[], now: number): string[];
  forgetMatches(ruleId: string): void;

  logRun(result: RunResult): number;
  runs(limit: number): RunLogEntry[];
  addHits(hits: RuleHit[], runId: number): void;
  hits(ruleId: string, since: number): RuleHit[];
  hitCounts(since: number): Map<string, number>;

  asks(): RuleAsk[];
  addAsk(ask: RuleAsk): void;
  resolveAsk(id: string, at: number): void;

  /** Drops logs older than `before`. */
  prune(before: number): void;
  /** Forgets what rules decided (levels, state matches), keeping logs and asks (Clear cache). */
  clearDecisions(): void;
  clear(): void;
}

interface RunRow {
  id: number;
  at: number;
  trigger: string;
  source: string;
  dry_run: number;
  summary: string;
}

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
  const upsertLevel = db.prepare(
    `INSERT INTO event_levels (event_id, level, rule_ids, decided_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (event_id) DO UPDATE SET level = excluded.level,
       rule_ids = excluded.rule_ids, decided_at = excluded.decided_at`,
  );

  const selectMatches = db.prepare('SELECT * FROM rule_matches');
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

  const insertRun = db.prepare(
    `INSERT INTO rule_runs (at, trigger, source, dry_run, summary, result)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const selectRuns = db.prepare(
    'SELECT id, at, trigger, source, dry_run, summary FROM rule_runs ORDER BY id DESC LIMIT ?',
  );
  const insertHit = db.prepare(
    'INSERT INTO rule_hits (rule_id, subject, event_id, at, run_id) VALUES (?, ?, ?, ?, ?)',
  );
  const selectHits = db.prepare(
    'SELECT rule_id, subject, event_id, at FROM rule_hits WHERE rule_id = ? AND at >= ? ORDER BY at DESC LIMIT 200',
  );
  const countHits = db.prepare(
    'SELECT rule_id, COUNT(*) AS n FROM rule_hits WHERE at >= ? GROUP BY rule_id',
  );

  const selectAsks = db.prepare('SELECT * FROM rule_asks ORDER BY created_at');
  const insertAsk = db.prepare(
    `INSERT INTO rule_asks (id, rule_id, issue_key, action, created_at, resolved_at)
     VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
  );
  const resolve = db.prepare(
    'UPDATE rule_asks SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL',
  );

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
          insertRule.run(rule.id, index, JSON.stringify(rule), now),
        );
      });
    },
    save(rule) {
      const { max } = maxPosition.get() as { max: number };
      upsertRule.run(rule.id, max + 1, JSON.stringify(rule), Date.now());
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
            level: row.level === 'needs_me' ? 'needs_me' : 'hidden',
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

    matches() {
      return (
        selectMatches.all() as {
          rule_id: string;
          subject: string;
          since: number;
          active: number;
        }[]
      ).map((row) => ({
        ruleId: row.rule_id,
        subject: row.subject,
        since: row.since,
        active: row.active === 1,
      }));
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
      return (selectRuns.all(limit) as unknown as RunRow[]).map((row) => ({
        id: row.id,
        at: row.at,
        trigger: row.trigger as RunLogEntry['trigger'],
        source: row.source as RunLogEntry['source'],
        dryRun: row.dry_run === 1,
        summary: JSON.parse(row.summary) as RunLogEntry['summary'],
      }));
    },
    addHits(hits, runId) {
      transaction(db, () => {
        for (const hit of hits) {
          insertHit.run(hit.ruleId, hit.subject, hit.eventId, hit.at, runId);
        }
      });
    },
    hits(ruleId, since) {
      return (
        selectHits.all(ruleId, since) as {
          rule_id: string;
          subject: string;
          event_id: string | null;
          at: number;
        }[]
      ).map((row) => ({
        ruleId: row.rule_id,
        subject: row.subject,
        eventId: row.event_id,
        at: row.at,
      }));
    },
    hitCounts(since) {
      return new Map(
        (countHits.all(since) as { rule_id: string; n: number }[]).map(
          (row) => [row.rule_id, row.n],
        ),
      );
    },

    asks() {
      return (
        selectAsks.all() as {
          id: string;
          rule_id: string;
          issue_key: string;
          action: string;
          created_at: number;
          resolved_at: number | null;
        }[]
      ).map((row) => ({
        id: row.id,
        ruleId: row.rule_id,
        issueKey: row.issue_key,
        action: JSON.parse(row.action) as Action,
        createdAt: row.created_at,
        resolvedAt: row.resolved_at,
      }));
    },
    addAsk(ask) {
      insertAsk.run(
        ask.id,
        ask.ruleId,
        ask.issueKey,
        JSON.stringify(ask.action),
        ask.createdAt,
        ask.resolvedAt,
      );
    },
    resolveAsk(id, at) {
      resolve.run(at, id);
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
    clearDecisions() {
      transaction(db, () => {
        db.exec('DELETE FROM event_levels');
        db.exec('DELETE FROM rule_matches');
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
