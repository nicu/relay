// Doc sources' reads (docs/plans/doc-sources.md), in main: project docs
// and fetches, the docs an issue sees, and a doc's snapshot. Search over
// doc passages is product knowledge's (`knowledgeDocSearch`, in its
// utility process).

import type { IssueDetails } from '../../shared/data/issue-models';
import type { QueryName } from '../../shared/data/queries';
import {
  docItemId,
  issueDocsOf,
  normalizeDocUrl,
} from '../../shared/docs/model';
import { docOutline, docSection } from '../../shared/docs/sections';
import type { DocRepository } from '../db/docs';
import type { KnowledgeRepository } from '../db/knowledge';
import type { Queries } from './queries';

export type DocQueryName = Extract<
  QueryName,
  'docSources' | 'issueDocs' | 'docRead'
>;

export function createDocQueries(deps: {
  docs: DocRepository;
  log: KnowledgeRepository;
  /** An issue's details as stored, or null. */
  details: (key: string) => IssueDetails | null;
}): Pick<Queries, DocQueryName> {
  const sources = (project?: string) => ({
    projectDocs: deps.docs.projectDocs(project),
    snapshots: deps.docs.snapshots(),
  });
  return {
    docSources: ({ project }) => ({ data: sources(project), syncedAt: null }),
    issueDocs: ({ key }) => {
      const details = deps.details(key.trim().toUpperCase());
      if (!details) return { data: null, syncedAt: null };
      const epicKey = details.issue.epic?.key;
      const epic = epicKey ? deps.details(epicKey) : null;
      return {
        data: issueDocsOf(details, epic, sources(details.issue.projectKey)),
        syncedAt: null,
      };
    },
    docRead: ({ docId, section }) => {
      const url = normalizeDocUrl(docId) ?? docId;
      const versions = deps.log.itemVersions(docItemId(url));
      const latest = versions.at(-1)?.item;
      if (latest?.kind !== 'doc.page') return { data: null, syncedAt: null };
      const { title, text } = latest.content;
      const found = section ? docSection(text, section) : null;
      if (section && !found)
        throw new Error(
          `No section “${section}” in ${title}: its outline lists them.`,
        );
      return {
        data: {
          docId: url,
          title,
          fetchedAt: latest.occurredAt,
          versions: versions.length,
          outline: docOutline(text),
          section: found?.heading ?? null,
          text: found?.text ?? text,
        },
        syncedAt: latest.occurredAt,
      };
    },
  };
}
