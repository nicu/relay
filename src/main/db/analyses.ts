// The analyzer's cache (0034_text_analyses.sql, docs/plans/text-analysis.md
// › Caching): one analysis per source, with what it was made from.

import type { Analysis, Named } from '../../shared/analysis';
import type { Database } from './database';

/** What an analysis reads: a mail message, a Jira comment event, a description. */
export type AnalysisSource = 'mail' | 'comment' | 'description';

export interface StoredAnalysis {
  contentHash: string;
  version: number;
  vocabularyHash: string;
  analysis: Analysis;
}

export interface AnalysisRepository {
  get(kind: AnalysisSource, id: string): StoredAnalysis | null;
  /** The analyses of these sources that are stored, by id. */
  many(kind: AnalysisSource, ids: readonly string[]): Map<string, Analysis>;
  put(kind: AnalysisSource, id: string, stored: StoredAnalysis): void;
  delete(kind: AnalysisSource, ids: readonly string[]): void;
  /** Every analysis of one kind (Disconnect). */
  clear(kind: AnalysisSource): void;
  /** Lets go of one kind's analyses but these sources' (their texts are gone). */
  keep(kind: AnalysisSource, ids: readonly string[]): void;
  /** What the vocabulary is built from: the stored issues (analysis/vocabulary.ts). */
  corpus(): Corpus;
}

/** The names and texts of the stored issues, for the analyzer's vocabulary. */
export interface Corpus {
  projectKeys: string[];
  /** Epics stored, and those issues name as theirs; the id is the key. */
  epics: Named[];
  /** From the issues' payloads; the id is the name, as links keep it. */
  components: Named[];
  labels: Named[];
  versions: Named[];
  /** Each issue's summary and description, one document each. */
  documents: string[];
}

/** Characters of a description read for the corpus. */
const DOCUMENT_CHARS = 4000;

interface Row {
  source_id: string;
  content_hash: string;
  version: number;
  vocabulary_hash: string;
  analysis: string;
}

const parse = (text: string): Analysis | null => {
  try {
    return JSON.parse(text) as Analysis;
  } catch {
    return null;
  }
};

export function createAnalysisRepository(db: Database): AnalysisRepository {
  const select = db.prepare(
    'SELECT * FROM text_analyses WHERE source_kind = ? AND source_id = ?',
  );
  const selectMany = db.prepare(
    `SELECT source_id, analysis FROM text_analyses
     WHERE source_kind = ? AND source_id IN (SELECT value FROM json_each(?))`,
  );
  const upsert = db.prepare(
    `INSERT INTO text_analyses (source_kind, source_id, content_hash, version,
       vocabulary_hash, analysis, made_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (source_kind, source_id) DO UPDATE SET
       content_hash = excluded.content_hash, version = excluded.version,
       vocabulary_hash = excluded.vocabulary_hash,
       analysis = excluded.analysis, made_at = excluded.made_at`,
  );
  const remove = db.prepare(
    `DELETE FROM text_analyses
     WHERE source_kind = ? AND source_id IN (SELECT value FROM json_each(?))`,
  );
  const removeKind = db.prepare(
    'DELETE FROM text_analyses WHERE source_kind = ?',
  );
  const removeOthers = db.prepare(
    `DELETE FROM text_analyses
     WHERE source_kind = ? AND source_id NOT IN (SELECT value FROM json_each(?))`,
  );
  const selectProjects = db.prepare(
    'SELECT DISTINCT project_key AS key FROM issues ORDER BY project_key',
  );
  const selectEpics = db.prepare(
    `SELECT key AS id, summary AS name FROM issues WHERE issue_type = 'Epic'
     UNION
     SELECT epic_key AS id, epic_summary AS name FROM issues
      WHERE epic_key IS NOT NULL AND epic_summary IS NOT NULL
     ORDER BY id`,
  );
  // Components, versions and labels by name: what a link and a rule name
  // them by (a component's Jira id says nothing to the user).
  const selectNamed = (path: string) =>
    db.prepare(
      `SELECT DISTINCT json_extract(n.value, '$.name') AS id,
                       json_extract(n.value, '$.name') AS name
         FROM issues i, json_each(i.raw, '${path}') n
        WHERE json_valid(i.raw) AND json_extract(n.value, '$.name') IS NOT NULL
        ORDER BY name`,
    );
  const selectComponents = selectNamed('$.fields.components');
  const selectVersions = selectNamed('$.fields.fixVersions');
  const selectLabels = db.prepare(
    `SELECT DISTINCT n.value AS id, n.value AS name
       FROM issues i, json_each(i.raw, '$.fields.labels') n
      WHERE json_valid(i.raw) AND n.type = 'text'
      ORDER BY name`,
  );
  const selectDocuments = db.prepare(
    `SELECT i.summary || char(10) || substr(coalesce(d.description_md, ''), 1, ?) AS text
       FROM issues i LEFT JOIN issue_details d ON d.key = i.key`,
  );

  return {
    get(kind, id) {
      const row = select.get(kind, id) as Row | undefined;
      const analysis = row ? parse(row.analysis) : null;
      return row && analysis
        ? {
            contentHash: row.content_hash,
            version: row.version,
            vocabularyHash: row.vocabulary_hash,
            analysis,
          }
        : null;
    },
    many(kind, ids) {
      const found = new Map<string, Analysis>();
      if (ids.length === 0) return found;
      for (const row of selectMany.all(kind, JSON.stringify(ids)) as {
        source_id: string;
        analysis: string;
      }[]) {
        const analysis = parse(row.analysis);
        if (analysis) found.set(row.source_id, analysis);
      }
      return found;
    },
    put(kind, id, stored) {
      upsert.run(
        kind,
        id,
        stored.contentHash,
        stored.version,
        stored.vocabularyHash,
        JSON.stringify(stored.analysis),
        Date.now(),
      );
    },
    delete(kind, ids) {
      if (ids.length > 0) remove.run(kind, JSON.stringify(ids));
    },
    clear(kind) {
      removeKind.run(kind);
    },
    keep(kind, ids) {
      removeOthers.run(kind, JSON.stringify(ids));
    },
    corpus() {
      const named = (rows: unknown[]) =>
        (rows as { id: unknown; name: unknown }[]).flatMap((r) =>
          typeof r.name === 'string' && r.name.trim()
            ? [{ id: String(r.id ?? r.name), name: r.name }]
            : [],
        );
      return {
        projectKeys: (selectProjects.all() as { key: string }[]).map(
          (r) => r.key,
        ),
        epics: named(selectEpics.all()),
        components: named(selectComponents.all()),
        labels: named(selectLabels.all()),
        versions: named(selectVersions.all()),
        documents: (
          selectDocuments.all(DOCUMENT_CHARS) as { text: string }[]
        ).map((r) => r.text),
      };
    },
  };
}
