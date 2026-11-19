// @vitest-environment node
// How well Similar issues finds real duplicates, on a real database
// (docs/plans/duplicates.md › Measured): Jira's Duplicate links are the
// answers. Reads a copy of the database, brought to the app's schema and
// its search index caught up; the file named is never written.
//
//   RELAY_DB="/path/to/relay.db" npm run eval:duplicates
//   RELAY_EVAL_MISSES=25 …   also lists the duplicates it misses
//
// Skipped without RELAY_DB, so the normal test run never reads one.

import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NEIGHBOURS,
  queryTerms,
  SHOW_AT,
  similarIssues,
  type DuplicateRecord,
} from '../../../shared/triage/duplicates';
import { HISTORY_DAYS } from '../../../shared/triage/suggest';
import { openDatabase, type Database } from '../../db/database';
import { createSearchRepository } from '../../db/search';
import { createTriageRepository } from '../../db/triage';

const DB = process.env.RELAY_DB;
const MISSES = Number(process.env.RELAY_EVAL_MISSES ?? 0);
/** Issues without a known duplicate, for how many each shows (noise). */
const SAMPLE = 200;
const BARS = [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7];
/** Issues whose matches are printed, to judge by eye. */
const EXAMPLES = 8;
const DAY = 86_400_000;

const say = (line = '') => process.stderr.write(`${line}\n`);
const pct = (part: number, whole: number) =>
  whole ? `${Math.round((100 * part) / whole)}%` : '–';

/** Every pair Jira links as a duplicate, each once, as stored. */
function duplicatePairs(db: Database): [string, string][] {
  const pairs = new Map<string, [string, string]>();
  const rows = db
    .prepare(`SELECT key, raw FROM issues WHERE raw LIKE '%uplicat%'`)
    .all() as { key: string; raw: string }[];
  for (const row of rows) {
    let links: unknown[] = [];
    try {
      links =
        (JSON.parse(row.raw) as { fields?: { issuelinks?: unknown[] } }).fields
          ?.issuelinks ?? [];
    } catch {
      continue;
    }
    for (const link of links as {
      type?: { name?: string };
      inwardIssue?: { key?: string };
      outwardIssue?: { key?: string };
    }[]) {
      if (!/duplicat/i.test(link.type?.name ?? '')) continue;
      const other = link.inwardIssue?.key ?? link.outwardIssue?.key;
      if (!other) continue;
      const pair = [row.key, other].sort() as [string, string];
      pairs.set(pair.join(' '), pair);
    }
  }
  return [...pairs.values()];
}

describe.skipIf(!DB)('Similar issues on a real database', () => {
  it('finds Jira’s duplicates, and shows little else', () => {
    // A copy, migrated and indexed: the file named stays as it was.
    const dir = mkdtempSync(path.join(tmpdir(), 'relay-eval-'));
    const copy = path.join(dir, 'relay.db');
    copyFileSync(DB!, copy);
    const db = openDatabase(copy);
    createSearchRepository(db, {
      me: () => null,
      richTextFields: () => [],
      now: Date.now,
    }).catchUp(1_000_000);
    const triage = createTriageRepository(db);
    const now = Date.now();

    /**
     * An issue's candidates, as triage would have shown them `at` (its
     * creation, for a pair: when it was filed), among issues that existed
     * then.
     */
    const ranked = (key: string, at: number) => {
      const issue = triage.records([key]).get(key) as
        | DuplicateRecord
        | undefined;
      const text = triage.issueText(key);
      if (!issue || !text) return null;
      const started = performance.now();
      const neighbours = triage
        .neighbours(queryTerms(text), NEIGHBOURS)
        .filter((one) => one.issue.createdAt <= at);
      const recent = (one: { issue: DuplicateRecord }) =>
        one.issue.status.category !== 'done' ||
        (one.issue.doneAt ?? 0) > at ||
        at - (one.issue.doneAt ?? one.issue.createdAt) <= HISTORY_DAYS * DAY;
      const input = { issue, text, neighbours, now: at };
      // What the app leaves out too: issues done more than 90 days before.
      const all = similarIssues({
        ...input,
        showAt: 0,
        max: NEIGHBOURS,
      }).filter(recent);
      const ms = performance.now() - started;
      const scored = similarIssues({
        ...input,
        ungated: true,
        max: NEIGHBOURS,
      });
      return {
        all,
        ms,
        retrieved: neighbours.map((one) => one.issue.key),
        scored: scored.map((one) => one.issue.key),
      };
    };

    const pairs = duplicatePairs(db);
    const known = new Set(pairs.flat());
    const sample = (
      db
        .prepare(
          `SELECT key FROM issues ORDER BY updated_at DESC LIMIT ${SAMPLE * 2}`,
        )
        .all() as { key: string }[]
    )
      .map((row) => row.key)
      .filter((key) => !known.has(key))
      .slice(0, SAMPLE);
    say(`\nDuplicate pairs in Jira: ${pairs.length}`);

    const run = (label: string) => {
      const times: number[] = [];
      const asks: {
        retrieved: boolean;
        scoredRank: number;
        rank: number;
        score: number;
        from: string;
        to: string;
      }[] = [];
      // Replayed as triage would have seen it: from the newer issue, when
      // it was filed, for the older one. What isn't stored isn't counted.
      for (const pair of pairs) {
        const records = triage.records(pair);
        if (records.size < 2) continue;
        const [to, from] = [...pair].sort(
          (x, y) => records.get(x)!.createdAt - records.get(y)!.createdAt,
        );
        const found = ranked(from, records.get(from)!.createdAt + 1);
        if (!found) continue;
        times.push(found.ms);
        const at = found.all.findIndex((one) => one.issue.key === to);
        asks.push({
          retrieved: found.retrieved.includes(to),
          scoredRank: found.scored.indexOf(to),
          rank: at,
          score: at >= 0 ? found.all[at].score : 0,
          from,
          to,
        });
      }
      // Noise: what issues with no known duplicate would show.
      const shownScores: number[][] = [];
      for (const key of sample) {
        const found = ranked(key, now);
        if (!found) continue;
        times.push(found.ms);
        shownScores.push(found.all.slice(0, 3).map((one) => one.score));
      }

      const ranks = (k: number, rank: (one: (typeof asks)[0]) => number) =>
        asks.filter((one) => rank(one) >= 0 && rank(one) < k).length;
      say(`\n── ${label} ──`);
      say(
        `Asks (the newer of each stored pair, when it was filed): ${asks.length}`,
      );
      say(
        `Found among the candidates: ${pct(asks.filter((one) => one.retrieved).length, asks.length)}`,
      );
      say(
        `Scored, no gate: top 1 ${pct(
          ranks(1, (one) => one.scoredRank),
          asks.length,
        )}, top 3 ${pct(
          ranks(3, (one) => one.scoredRank),
          asks.length,
        )}, top 10 ${pct(
          ranks(10, (one) => one.scoredRank),
          asks.length,
        )}`,
      );
      say('Bar   duplicate shown (top 3)   shown per other issue (0-3)');
      for (const bar of BARS) {
        const hits = asks.filter(
          (one) => one.rank >= 0 && one.rank < 3 && one.score >= bar,
        ).length;
        const noise =
          shownScores.reduce(
            (sum, scores) => sum + scores.filter((s) => s >= bar).length,
            0,
          ) / Math.max(1, shownScores.length);
        say(
          `${bar.toFixed(2)}  ${pct(hits, asks.length).padStart(6)}                    ${noise.toFixed(2)}`,
        );
      }
      times.sort((x, y) => x - y);
      say(
        `Time per issue: median ${times[Math.floor(times.length / 2)]?.toFixed(1) ?? '–'} ms, p95 ${times[Math.floor(times.length * 0.95)]?.toFixed(1) ?? '–'} ms`,
      );

      const missed = asks.filter((one) => one.rank < 0 || one.rank >= 3);
      for (const one of missed.slice(0, MISSES)) {
        const a = triage.records([one.from]).get(one.from)?.summary ?? '?';
        const b = triage.records([one.to]).get(one.to)?.summary ?? '?';
        say(
          `  missed (rank ${one.rank})  ${one.from} ${a}\n                        ${one.to} ${b}`,
        );
      }
      // What it shows at the app's bar for a few issues: judge by eye.
      const bar = SHOW_AT;
      say(`At the app's bar (${bar}), a few issues and what they'd show:`);
      for (const key of sample.slice(0, MISSES ? 0 : EXAMPLES)) {
        const found = ranked(key, now);
        const shown = found?.all.filter((one) => one.score >= bar).slice(0, 3);
        if (!shown?.length) continue;
        say(`  ${key} ${triage.records([key]).get(key)?.summary ?? ''}`);
        for (const one of shown)
          say(
            `     ${one.score.toFixed(2)} ${one.issue.key} ${one.issue.summary}\n          ${one.reasons.join(' · ') || '—'}`,
          );
      }
      return times.length;
    };

    /** What the app shows for an issue `at`, as Similar issues runs it: its keys. */
    const appShown = (key: string, at: number) => {
      const issue = triage.records([key]).get(key) as
        | DuplicateRecord
        | undefined;
      const text = triage.issueText(key);
      if (!issue || !text) return null;
      const started = performance.now();
      const neighbours = triage
        .neighbours(queryTerms(text), NEIGHBOURS)
        .filter((one) => one.issue.createdAt <= at);
      const shown = similarIssues({ issue, text, neighbours, now: at });
      const recent = shown.filter(
        (one) =>
          one.issue.status.category !== 'done' ||
          (one.issue.doneAt ?? 0) > at ||
          at - (one.issue.doneAt ?? one.issue.createdAt) <= HISTORY_DAYS * DAY,
      );
      return {
        keys: recent.map((one) => one.issue.key),
        ms: performance.now() - started,
      };
    };

    /** One line: the duplicates the app shows, its noise and its time. */
    const asShown = (label: string) => {
      let asks = 0;
      let hits = 0;
      const times: number[] = [];
      for (const pair of pairs) {
        const records = triage.records(pair);
        if (records.size < 2) continue;
        const [to, from] = [...pair].sort(
          (x, y) => records.get(x)!.createdAt - records.get(y)!.createdAt,
        );
        const found = appShown(from, records.get(from)!.createdAt + 1);
        if (!found) continue;
        asks++;
        times.push(found.ms);
        if (found.keys.includes(to)) hits++;
      }
      let shownSum = 0;
      let issues = 0;
      for (const key of sample) {
        const found = appShown(key, now);
        if (!found) continue;
        issues++;
        times.push(found.ms);
        shownSum += found.keys.length;
      }
      times.sort((x, y) => x - y);
      say(
        `${label.padEnd(36)} ${pct(hits, asks).padStart(5)} shown   ${(shownSum / Math.max(1, issues)).toFixed(2)} others per issue   ${times[Math.floor(times.length / 2)]?.toFixed(1)} ms median, ${times[Math.floor(times.length * 0.95)]?.toFixed(1)} ms p95`,
      );
    };

    const counted = run('Words');
    say('\n── As the app shows it ──');
    asShown('Words');
    db.close();
    rmSync(dir, { recursive: true, force: true });
    expect(counted).toBeGreaterThan(0);
  }, 1_800_000);
});
