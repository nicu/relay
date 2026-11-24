// The reads beside the core registry (data/queries.ts) that are a function
// of what's stored alone, composed once for both registries: main's
// (account/open.ts) and the read worker's (reads/registry.ts), each over its
// own connection. Each area's read is its own `*-queries.ts`, given the
// repositories it reads.

import { isoDate } from '../../shared/calendar';
import { releaseLanes } from '../../shared/release-lanes';
import type { RichTextField } from '../../shared/rich-fields';
import type { SyncMarkers } from '../../shared/data/outbox';
import type { Database } from '../db/database';
import type { ErrorLogRepository } from '../db/error-log';
import type { McpRequestRepository } from '../db/mcp-requests';
import { repositoriesOf } from '../db/repositories';
import type { SearchRepository } from '../db/search';
import type { Settings } from '../db/settings';
import { createChangeSetQueries } from './change-set-queries';
import { createConversationQueries } from './conversation-queries';
import { createDecisionQueries } from './decision-queries';
import { createErrorQueries } from './error-queries';
import { createFieldQueries } from './field-queries';
import { createMcpRequestQueries } from './mcp-request-queries';
import { createMentionQueries } from './mention-queries';
import type { CoreQueries } from './queries';
import { createReleaseQueries } from './release-queries';
import { createSearchPageQueries } from './search-queries';
import { createSkillQueries } from './skill-queries';

/**
 * What both registries read from settings as main keeps them: the Releases
 * page's lanes, and Jira's versions (`jira.versions`, `jira.releasedVersions`).
 */
export function queryDepsFrom(settings: Settings) {
  const allVersions = () => settings.get('jira.versions') ?? {};
  const releasedVersions = () => settings.get('jira.releasedVersions') ?? {};
  return {
    allVersions,
    releasedVersions,
    /** The Releases page's releases, by key: its list's lists. */
    releaseLaneKeys: () =>
      releaseLanes(allVersions(), releasedVersions(), isoDate(new Date())).map(
        (lane) => lane.key,
      ),
  };
}

export function createStoredQueries(deps: {
  db: Database;
  settings: Settings;
  core: Pick<CoreQueries, 'projectPage' | 'issueList'>;
  search: SearchRepository;
  /** The site's rich-text fields, once looked up. */
  richTextFields: () => RichTextField[];
  /** Changes not in Jira yet, by issue. */
  outbox: { markers(key: string): Map<string, SyncMarkers> };
  /** MCP's approval requests (main's expires them on its schedule). */
  requests: Pick<McpRequestRepository, 'waiting'>;
  /** The error log's table (main's is its log's own). */
  errors: ErrorLogRepository;
}) {
  const repositories = repositoriesOf(deps.db);
  const { allVersions, releasedVersions } = queryDepsFrom(deps.settings);
  return {
    ...createReleaseQueries({
      projectPage: deps.core.projectPage,
      issueList: deps.core.issueList,
      notes: repositories.releaseNotes,
      allVersions,
      releasedVersions,
    }),
    // An epic's decision record (docs/plans/decision-record.md).
    ...createDecisionQueries({ decisions: repositories.decisions }),
    // The Search page's comments and decisions.
    ...createSearchPageQueries({
      search: deps.search,
      decisions: repositories.decisions,
    }),
    // The Assistant's (docs/assistant.md).
    ...createSkillQueries({ skills: repositories.skills }),
    ...createConversationQueries({
      conversations: repositories.conversations,
      rules: repositories.rules,
    }),
    ...createFieldQueries({
      issueDetails: repositories.issueDetails,
      syncState: repositories.syncState,
      richTextFields: deps.richTextFields,
      outbox: deps.outbox,
    }),
    ...createMentionQueries({
      mentions: repositories.mentions,
      richTextFields: deps.richTextFields,
    }),
    // What waits for review: change sets and MCP's requests.
    ...createChangeSetQueries({ changeSets: repositories.changeSets }),
    ...createMcpRequestQueries({
      requests: deps.requests,
      rules: repositories.rules,
    }),
    ...createErrorQueries({ errors: deps.errors }),
  };
}
