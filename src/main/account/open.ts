// The open account (docs/plans/multi-account.md › The app's context and
// the shown account's): its database and every feature that reads or
// writes it, made from the app's context by `openAccount`.

import { app, net } from 'electron';
import { statSync } from 'node:fs';
import path from 'node:path';
import type { AppContext } from '../core/context';
import type { AccountContext } from './context';
import { adoptAppSettings } from '../db/app-database';
import { createScope } from './scope';
import { ownerKey } from '../accounts';
import { openDatabase } from '../db/database';
import { clearDataSizes } from '../db/storage';
import { createSettings } from '../db/settings';
import { registerAppFeature } from '../features/app';
import { registerAttachments } from '../features/attachments';
import { registerAvatars } from '../features/avatars';
import { registerInbox } from '../features/inbox';
import { registerIssues } from '../features/issues';
import { createQueries, type Queries } from '../data/queries';
import { createSkillQueries } from '../data/skill-queries';
import { createConversationQueries } from '../data/conversation-queries';
import { createFieldQueries } from '../data/field-queries';
import { createHandoverQueries } from '../data/handover-queries';
import { createMentionQueries } from '../data/mention-queries';
import { createTriageQueries } from '../data/triage-queries';
import { topics } from '../../shared/data/topics';
import { createCommitActivity } from '../data/waiting';
import { createTriageRepository } from '../db/triage';
import { registerTriage } from '../features/triage';
import { createFieldSuggestionQueries } from '../data/field-suggestion-queries';
import { createActivityQueries } from '../data/activity-queries';
import { createErrorQueries } from '../data/error-queries';
import { createChangeSetQueries } from '../data/change-sets';
import { createMcpRequestQueries } from '../data/mcp-mutations';
import { createWorklogDraftRepository } from '../db/worklog-drafts';
import { keepWindow } from '../../shared/settings';
import { withFeedDaysOff } from '../../shared/calendar';
import { registerDataIpc } from '../ipc/data';
import { createWrite } from '../data/mutations';
import { registerWriteCommands } from '../features/write-commands';
import { registerChangeSets } from '../features/change-sets';
import { registerJiraConnection } from '../features/jira-connection';
import { registerMcp } from '../features/mcp';
import { registerPlugins } from '../features/plugins';
import { registerOffline } from '../features/offline';
import { registerLoadLog } from '../features/load-log';
import { registerIndexing } from '../features/indexing';
import { registerReadWorker } from '../features/read-worker';
import { registerOutbox } from '../features/outbox';
import { createPendingFiles } from '../sync/pending-files';
import { registerRules } from '../features/rules';
import { registerSettings } from '../features/settings';
import { registerTabs } from '../features/tabs';
import { registerFilters } from '../features/filters';
import { registerProjects } from '../features/projects';
import { registerSetup } from '../features/setup';
import { registerUndo } from '../features/undo';
import { registerCalendarFeed } from '../features/calendar-feed';
import { registerSearch } from '../features/search';
import { registerWeek } from '../features/week';
import { registerActivity } from '../features/activity';
import { registerKnowledge } from '../features/knowledge';
import { registerDocs } from '../features/docs';
import { registerDecisions } from '../features/decisions';
import { registerEvidence } from '../features/evidence';
import { createDecisionQueries } from '../data/decision-queries';
import { createSearchPageQueries } from '../data/search-queries';
import { createBugQueries, knowledgeLogStamp } from '../data/bug-queries';
import { registerReleases } from '../features/releases';
import { createReleaseQueries } from '../data/release-queries';
import { createReleaseNotesRepository } from '../db/release-notes';
import { createDocQueries } from '../data/doc-queries';
import { createDecisionRepository } from '../db/decisions';
import { createDocRepository } from '../db/docs';
import { createKnowledgeRepository } from '../db/knowledge';
import { createMcpToolset } from '../mcp/tools';
import { createErrorLog } from '../errors/log';
import { registerErrors } from '../features/errors';
import { DEMO_DIR, DEMO_JIRA } from '../demo';
import { seedDemo } from '../demo/seed';
import { demoJiraText } from '../demo/remote';
import { registerAgents } from '../features/agents';
import { registerStandup } from '../features/standup';
import { registerHandover } from '../features/handover';
import { registerAssistant } from '../features/assistant';
import { accountSecrets } from '../secrets';

/** What the app holds whichever account is open. */
export type AppBase = Omit<AppContext, 'db' | 'settings' | 'errors'>;

/**
 * The app's context for what the app registers once (updates, spotlight,
 * the menu): its database, settings and error log are the open account's,
 * read at each use, so they follow a switch.
 */
export function liveContext(
  base: AppBase,
  current: () => AccountContext,
): AppContext {
  return Object.defineProperties(
    { ...base },
    {
      db: { get: () => current().db, enumerable: true },
      settings: { get: () => current().settings, enumerable: true },
      errors: { get: () => current().errors, enumerable: true },
    },
  ) as AppContext;
}

/**
 * Opens the account whose folder `accounts` names (src/main/accounts.ts)
 * and registers every feature that reads or writes its data: what main.ts
 * did at startup for the one account it held.
 */
export function openAccount(base: AppBase): AccountContext {
  const { accounts } = base;
  const dbFile = accounts.dbFile;
  const db = openDatabase(dbFile);
  const settings = createSettings(db);
  const owner = {
    site: settings.get('jira.site'),
    account: settings.get('jira.account'),
  };
  if (owner.site && owner.account) {
    accounts.claim(ownerKey(owner.site.url, owner.account.id));
  }
  // What app.db holds came from the first account opened with it.
  adoptAppSettings(base.appSettings, settings);
  // Everything this account starts, stopped when it closes.
  const scope = createScope();
  // A feature failing to start closes what started before it, and the
  // database, so the next try (main.ts › reopen) starts clean.
  try {
    // Its own Assistant keys and calendar feed (secrets.ts), named by the
    // account; one signing in for the first time is named once it has.
    const folder = path.basename(accounts.dataDir);
    const context: AppContext = {
      ...base,
      secrets: accountSecrets(base.secrets, () => accounts.shown() ?? folder),
      commands: base.commands.scoped(scope),
      stores: base.stores.scoped(scope),
      scope,
      db,
      settings,
      // Late work from this account, once it has closed, records nothing.
      errors: createErrorLog(db, { closed: () => scope.closed }),
    };

    // The demo's Northwind, in the first folder only: not in one opened to
    // add an account.
    if (DEMO_DIR && (accounts.shown() !== null || accounts.list().length === 0))
      seedDemo(context, DEMO_DIR, DEMO_JIRA);
    // Feature modules register their commands and stores. Add new ones here.
    registerAppFeature(context);
    // Before the features that read the preferences at startup.
    const preferences = registerSettings(context, { dbFile });
    const jira = registerJiraConnection(context);
    const load = registerLoadLog(context);
    const data = registerIssues(
      context,
      jira,
      load.announced,
      // Offline, the demo's Search Jira finds its issues stored nowhere yet.
      DEMO_DIR && !DEMO_JIRA ? demoJiraText : undefined,
    );
    load.watch(data.sync);
    registerIndexing({
      sync: data.sync,
      search: data.search,
      mentions: data.mentions,
      errors: context.errors,
      // A chunk queued as the account closes finds its database closed: it
      // runs only while the account is open.
      schedule: (work) =>
        void setImmediate(() => {
          if (!scope.closed) work();
        }),
    });
    registerErrors(context, {
      changed: (changed) => data.sync.changed(changed),
    });
    // Files added in the app, on disk until Jira has them.
    const pendingFiles = createPendingFiles(
      path.join(accounts.dataDir, 'attachments'),
    );
    // Undo steps don't outlive the app: the bytes they kept go too.
    pendingFiles.sweepUndo();
    const attachments = registerAttachments(context, {
      jira,
      issueDetails: data.issueDetails,
      changed: (changed) => data.sync.changed(changed),
      pendingFiles,
    });
    const avatars = registerAvatars(context);
    registerOffline(context, { jira, data, attachments, avatars });
    const outbox = registerOutbox(context, jira, data, pendingFiles);
    // Before the rules and drafts, which read its days off.
    registerCalendarFeed(context);
    const inbox = registerInbox(context, jira, data, outbox, pendingFiles);
    registerRules(context, jira, data, inbox);
    registerWeek(context);
    registerSearch(context);
    const activity = registerActivity(context, jira, data);
    const knowledge = registerKnowledge(context, jira, data, dbFile);
    scope.on(app, 'will-quit', () => void knowledge.stop());
    // People's last commits, for whom issues wait on (Quiet reviewer): read
    // again whenever knowledge changes, kept for the rules' synchronous reads.
    const commitActivity = createCommitActivity(() =>
      knowledge.queries.knowledgeLastCommits({}),
    );
    inbox.setCommitSource(commitActivity.current);
    void commitActivity.refresh();
    data.sync.onChanged((changed) => {
      if (changed.includes(topics.knowledge())) void commitActivity.refresh();
    });
    const triageRepository = createTriageRepository(db);
    const undo = registerUndo(context, data.sync);
    const tabs = registerTabs(context, data, undo.record);
    registerFilters(context, undo.record);
    registerSetup(context, registerProjects(context, jira, undo.record));
    const coreQueries = createQueries({
      ...data,
      outbox,
      inbox: inbox.shown,
      inboxEvents: inbox.inbox,
      rules: inbox.rules,
      rulesService: inbox.rulesService,
      statuses: inbox.statuses,
      notifications: inbox.notifications,
      customFields: data.customFields,
      keepFor: () => keepWindow(context.stores.get('app.preferences')),
      about: {
        version: app.getVersion(),
        // No build stamp yet: the main bundle's own file time stands in.
        buildDate: statSync(__filename).mtime.toISOString(),
        dbFile,
      },
      attachmentCache: attachments.cacheStats,
      clearSizes: () =>
        clearDataSizes(
          db,
          attachments.cacheStats().bytes + avatars.cacheStats().bytes,
        ),
    });
    // The Assistant's reads (docs/assistant.md), from their own files.
    const queries: Queries = {
      ...coreQueries,
      ...createSkillQueries({ db }),
      ...createConversationQueries({ db }),
      ...createFieldQueries({ data, outbox }),
      ...createFieldSuggestionQueries({ db }),
      // Answered by product knowledge's utility process.
      ...knowledge.queries,
      ...createMentionQueries({
        mentions: data.mentions,
        richTextFields: data.richTextFields,
        issueCode: (key) => knowledge.queries.knowledgeIssueCode({ key }),
      }),
      // The handover before the user's own day off (shared/handover.ts).
      ...createHandoverQueries({
        issues: data.issues,
        events: inbox.inbox,
        details: data.issueDetails,
        issueCode: (key) => knowledge.queries.knowledgeIssueCode({ key }),
        calendar: () =>
          withFeedDaysOff(
            context.stores.get('app.preferences'),
            context.stores.get('calendar.feed').daysOff,
          ),
        me: () => settings.get('jira.account')?.id ?? null,
        person: (id) => data.person(id),
      }),
      // Triage's suggestions and Inbox's Quiet reviewer
      // (docs/plans/triage-suggestions.md).
      ...createTriageQueries({
        triage: triageRepository,
        links: (keys) => triageRepository.links(keys),
        mentions: (keys) => triageRepository.mentions(keys),
        // The followed projects' open epics: the sidebar's, and any stored.
        openEpics: () => {
          const followed = context.stores.get('projects.followed');
          const listed = data.issues
            .list('epics')
            .filter(
              (epic) =>
                epic.status.category !== 'done' &&
                followed.includes(epic.projectKey),
            )
            .map((epic) => ({ key: epic.key, summary: epic.summary }));
          const seen = new Set(listed.map((epic) => epic.key));
          return [
            ...listed,
            ...triageRepository
              .openEpics(followed)
              .filter((epic) => !seen.has(epic.key)),
          ];
        },
        people: () => data.people(),
        me: () => settings.get('jira.account')?.id ?? null,
        now: () => Date.now(),
        related: (keys) => knowledge.queries.knowledgeRelated({ keys }),
        fileAuthors: (groups) =>
          knowledge.queries.knowledgeFileAuthors({ groups }),
        waiting: inbox.waiting,
      }),
      ...createErrorQueries({ errors: context.errors.repository }),
      ...createChangeSetQueries({ repo: inbox.changeSets }),
      // An epic's decision record (docs/plans/decision-record.md).
      ...createDecisionQueries({ decisions: createDecisionRepository(db) }),
      // The Search page's comments, docs and decisions.
      ...createSearchPageQueries({
        search: data.search,
        log: createKnowledgeRepository(db),
        decisions: createDecisionRepository(db),
      }),
      // A project's bugs (shared/bug-evidence.ts).
      ...createBugQueries({
        log: createKnowledgeRepository(db),
        stamp: knowledgeLogStamp(db),
        issues: data.issues,
        now: () => Date.now(),
      }),
      ...createMcpRequestQueries({
        requests: inbox.requests,
        rules: () => inbox.rules.list(),
      }),
      // Doc sources (docs/plans/doc-sources.md).
      ...createDocQueries({
        docs: createDocRepository(db),
        log: createKnowledgeRepository(db),
        details: (key) => coreQueries.issueDetails({ key }).data,
      }),
      ...createActivityQueries({
        activity: activity.activity,
        issues: data.issues,
        worklogs: data.worklogs,
        syncState: data.syncState,
        repositories: () => context.stores.get('app.preferences').repositories,
        projects: () => context.stores.get('jira.projects'),
        drafts: createWorklogDraftRepository(db),
        preferences: () => context.stores.get('app.preferences'),
        calendar: () =>
          withFeedDaysOff(
            context.stores.get('app.preferences'),
            context.stores.get('calendar.feed').daysOff,
          ),
        me: () => settings.get('jira.account')?.id ?? null,
      }),
      // Release readiness: the project's issues against the git tags.
      ...createReleaseQueries({
        projectPage: coreQueries.projectPage,
        issues: data.issues,
        log: createKnowledgeRepository(db),
        notes: createReleaseNotesRepository(db),
        openVersions: (project) =>
          settings.get('jira.versions')?.[project] ?? [],
      }),
    };
    const write = createWrite(inbox.mutations, undo.record, (touched) =>
      data.sync.changed(touched),
    );
    scope.add(registerDataIpc(queries, write, data.sync, load.read));
    // The heavy reads, off main: windows ask the data process directly.
    registerReadWorker(context, {
      dbFile,
      sync: data.sync,
      took: load.readInWorker,
    });
    registerWriteCommands(
      context,
      write,
      queries,
      inbox.rules,
      (touched) => data.sync.changed(touched),
      outbox,
    );
    registerDocs(context, {
      write,
      queries,
      jira,
      changed: (touched) => data.sync.changed(touched),
    });
    registerDecisions(context, { write });
    // Evidence on issues' code (docs/plans/product-knowledge.md › 10).
    registerEvidence(context, {
      write,
      queries,
      data,
      inbox,
      changed: (touched) => data.sync.changed(touched),
    });
    registerTriage(context, { write, queries });
    registerReleases(context, { write, queries });
    const changeSets = registerChangeSets(context, {
      write,
      queries,
      repo: inbox.changeSets,
      changed: (touched) => data.sync.changed(touched),
    });
    registerPlugins(context, { queries, write });
    const mcpTools = createMcpToolset({
      queries,
      mutations: inbox.mutations,
      commands: context.commands,
      stores: context.stores,
      sync: data.sync,
      requests: inbox.requests,
      online: () => net.isOnline(),
    });
    registerAssistant(context, {
      queries,
      mutations: inbox.mutations,
      record: undo.record,
      changed: (changed) => data.sync.changed(changed),
      mcpTools,
      proposeChanges: changeSets.propose,
    });
    registerAgents(context, { queries });
    registerStandup(context, { queries });
    registerHandover(context, { queries, write, outbox, sync: data.sync });
    const mcp = registerMcp(context, {
      host: context.mcp,
      toolset: mcpTools,
      requests: inbox.requests,
      changed: (changed) => data.sync.changed(changed),
    });
    preferences.attachData({
      data,
      inbox,
      mcp,
      attachments,
      avatars,
      tabs,
      jira,
    });

    return {
      ...context,
      dbFile,
      dataDir: accounts.dataDir,
      close() {
        scope.close();
        // After its processes: they hold the file open.
        db.close();
      },
    };
  } catch (error) {
    scope.close();
    db.close();
    throw error;
  }
}
