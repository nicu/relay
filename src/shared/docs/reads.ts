// What doc reads return (docs/plans/doc-sources.md): to the window, MCP
// and plugins alike.

import type { DocSnapshotInfo, ProjectDoc, ResolvedDoc } from './model';
import type { DocHeading } from './sections';

/** Project docs and every doc's last fetch: what a rail resolves docs from. */
export interface DocSources {
  projectDocs: ProjectDoc[];
  snapshots: DocSnapshotInfo[];
}

/** A doc's latest snapshot (`docs_read`), whole or one section. */
export interface DocRead {
  docId: string;
  title: string;
  /** When this version was fetched (epoch ms). */
  fetchedAt: number;
  /** How many different versions were kept. */
  versions: number;
  outline: DocHeading[];
  /** The section asked for, as found; null: the whole doc. */
  section: DocHeading | null;
  /** Markdown. */
  text: string;
}

/** What `docs.add`, `docs.refresh` return: each doc and how its fetch went. */
export interface DocsFetched {
  docs: {
    url: string;
    status: DocSnapshotInfo['status'];
    error: string | null;
  }[];
}

export type { ResolvedDoc };
