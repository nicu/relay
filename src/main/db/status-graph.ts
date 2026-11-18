// The moves Relay has seen between statuses (docs/plans/playbooks.md ›
// Status routes), per project: those Jira listed for each issue it read
// (`issue_transitions`) and every status change in the history
// (`inbox_events`, `activity_events`). Read only.

import type { IssueStatus, StatusCategory } from '../../shared/data/models';
import type { StatusEdge } from '../../shared/status-routes';
import { rowsOf, type Database } from './database';

export interface StatusGraph {
  /** A project's moves seen, with the issue type each was seen on. */
  edges(projectKey: string): StatusEdge[];
  /** Its statuses by id, named as last seen. */
  statuses(projectKey: string): Map<string, IssueStatus>;
}

interface Move {
  to: { id: string; name: string; category: StatusCategory };
}

export function createStatusGraph(db: Database): StatusGraph {
  const changes = db.prepare(
    `SELECT json_extract(e.payload, '$.fromId') AS f,
            json_extract(e.payload, '$.toId') AS t,
            json_extract(e.payload, '$.from') AS fn,
            json_extract(e.payload, '$.to') AS tn,
            i.issue_type AS type
     FROM (
       SELECT issue_key, payload FROM inbox_events WHERE type = 'status'
       UNION ALL
       SELECT issue_key, payload FROM activity_events WHERE type = 'status'
     ) e
     JOIN issues i ON i.key = e.issue_key
     WHERE i.project_key = ?`,
  );
  const listed = db.prepare(
    `SELECT t.json AS json, i.issue_type AS type, i.status_id AS sid,
            i.status_name AS sname, i.status_category AS scat
     FROM issue_transitions t JOIN issues i ON i.key = t.key
     WHERE i.project_key = ?`,
  );

  const read = (projectKey: string) => {
    const edges: StatusEdge[] = [];
    const named = new Map<string, IssueStatus>();
    const name = (id: string, nameOf: string | null, category?: string) => {
      if (!id || !nameOf) return;
      const known = named.get(id);
      named.set(id, {
        id,
        name: nameOf,
        category: (category ??
          known?.category ??
          'indeterminate') as StatusCategory,
      });
    };
    for (const row of rowsOf<{
      f: string | null;
      t: string | null;
      fn: string | null;
      tn: string | null;
      type: string;
    }>(changes.all(projectKey))) {
      if (!row.f || !row.t) continue;
      edges.push({ from: row.f, to: row.t, type: row.type });
      if (!named.has(row.f)) name(row.f, row.fn);
      if (!named.has(row.t)) name(row.t, row.tn);
    }
    for (const row of rowsOf<{
      json: string;
      type: string;
      sid: string;
      sname: string;
      scat: string;
    }>(listed.all(projectKey))) {
      name(row.sid, row.sname, row.scat);
      try {
        const set = JSON.parse(row.json) as { from?: string; moves?: Move[] };
        const from = set.from ?? row.sid;
        for (const move of set.moves ?? []) {
          edges.push({ from, to: move.to.id, type: row.type });
          name(move.to.id, move.to.name, move.to.category);
        }
      } catch {
        // A set that doesn't read as one: its moves aren't known.
      }
    }
    return { edges, named };
  };

  return {
    edges: (projectKey) => read(projectKey).edges,
    statuses: (projectKey) => read(projectKey).named,
  };
}
