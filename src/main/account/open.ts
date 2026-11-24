import { releaseLanes } from '../../shared/release-lanes';
// The open account (docs/plans/multi-account.md › The app's context and
// the shown account's): its database and every feature that reads or
// writes it, made from the app's context by `openAccount`.

import { topics } from '../../shared/data/topics';
import { app, net, powerMonitor } from 'electron';
import { statSync } from 'node:fs';
import path from 'node:path';
import type { AppContext } from '../core/context';
import type { AccountContext } from './context';
import { adoptAppSettings } from '../db/app-database';
import { createScope } from './scope';
import { ownerKey, removeRetiredFiles } from '../accounts';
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
import { createSkillsRepository } from '../db/skills';
import { createConversationQueries } from '../data/conversation-queries';
import { createFieldQueries } from '../data/field-queries';
import { createMentionQueries } from '../data/mention-queries';
import { registerTriage } from '../features/triage';
import { createFieldSuggestionQueries } from '../data/field-suggestion-queries';
import { createActivityQueries } from '../data/activity-queries';
import { createErrorQueries } from '../data/error-queries';
import { createChangeSetQueries } from '../data/change-sets';
import { createMcpRequestQueries } from '../data/mcp-mutations';
import { createWorklogDraftRepository } from '../db/worklog-drafts';
import { keepWindow } from '../../shared/settings';
import { addDays, isoDate, withFeedDaysOff } from '../../shared/calendar';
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
import { registerSetup } from '../features/setup';
import { registerUndo } from '../features/undo';
import { registerCalendarFeed } from '../features/calendar-feed';
import { registerSearch } from '../features/search';
import { registerWeek } from '../features/week';
import { registerActivity } from '../features/activity';
import { registerDecisions } from '../features/decisions';
import { registerTimers } from '../features/timers';
import { registerStatusRoutes } from '../features/status-routes';
import { registerPlaybooks } from '../features/playbooks';
import { registerGitWatch } from '../features/git-watch';
import { createStatusGraph } from '../db/status-graph';
import { createTimerRepository } from '../db/timers';
import { createDecisionQueries } from '../data/decision-queries';
import { createSearchPageQueries } from '../data/search-queries';
import { registerReleases } from '../features/releases';
import { createReleaseQueries } from '../data/release-queries';
import { createReleaseNotesRepository } from '../db/release-notes';
import { createDecisionRepository } from '../db/decisions';
import { createTriageQueries } from '../data/triage-queries';
import { createHandoverQueries } from '../data/handover-queries';
import { createTriageRepository } from '../db/triage';
import { createPeopleRepository } from '../db/people';
import { createMcpToolset } from '../mcp/tools';
import { createErrorLog } from '../errors/log';
import { registerErrors } from '../features/errors';
import { DEMO_DIR, DEMO_JIRA } from '../demo';
import { DEMO_ME_ID, placeDemoDayOff, seedDemo } from '../demo/seed';
import { demoJiraText } from '../demo/remote';
import { registerDemoSeed } from '../demo/seed-command';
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
  // Product knowledge's index and embeddings, from an earlier version.
  removeRetiredFiles(path.dirname(dbFile));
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
    // The demo's day off, on the next working day whenever it opens: today
    // is always the day before one (My work's handover notice).
    if (DEMO_DIR && context.settings.get('jira.account')?.id === DEMO_ME_ID)
      placeDemoDayOff(context.settings, isoDate(new Date()));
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
    // The Assistant's default skills, once as the account opens, so reading
    // them never writes (docs/skills.md).
    if (createSkillsRepository(db).seed()) data.sync.changed([topics.skills()]);
    // A capture saved, deleted or brought back: this account's windows hear.
    context.scope.add(
      context.captures.onChange(() => data.sync.changed([topics.captures()])),
    );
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
      reads: data.cache,
      pendingFiles,
    });
    const avatars = registerAvatars(context, data.cache);
    registerOffline(context, { jira, data, attachments, avatars });
    const outbox = registerOutbox(context, jira, data, pendingFiles);
    // Before the rules and drafts, which read its days off.
    registerCalendarFeed(context);
    const inbox = registerInbox(
      context,
      jira,
      data,
      outbox,
      pendingFiles,
      load.worked,
    );
    registerRules(context, jira, data, inbox);
    registerWeek(context);
    registerSearch(context);
    const activity = registerActivity(context, jira, data);
    const undo = registerUndo(context, data.sync);
    const tabs = registerTabs(context, data, undo.record);
    registerFilters(context, undo.record);
    registerSetup(context);
    const coreQueries = createQueries({
      ...data,
      releaseLaneKeys: () =>
        releaseLanes(
          settings.get('jira.versions') ?? {},
          settings.get('jira.releasedVersions') ?? {},
          isoDate(new Date()),
        ).map((lane) => lane.key),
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
    const people = createPeopleRepository(db);
    const triage = createTriageRepository(db);
    const triageQueries = () =>
      createTriageQueries({
        triage,
        links: (keys) => triage.links(keys),
        mentions: (keys) => triage.mentions(keys),
        // The site's projects' open epics: the sidebar's, and any stored.
        openEpics: () => {
          const projects = context.stores.get('jira.projects');
          const listed = data.issues
            .list('epics')
            .filter(
              (epic) =>
                epic.status.category !== 'done' &&
                projects.includes(epic.projectKey),
            )
            .map((epic) => ({ key: epic.key, summary: epic.summary }));
          const seen = new Set(listed.map((epic) => epic.key));
          return [
            ...listed,
            ...triage.openEpics(projects).filter((epic) => !seen.has(epic.key)),
          ];
        },
        me: () => settings.get('jira.account')?.id ?? null,
        now: () => Date.now(),
      });
    // The Assistant's reads (docs/assistant.md), from their own files.
    const queries: Queries = {
      ...coreQueries,
      ...createSkillQueries({ db }),
      ...createConversationQueries({ db }),
      ...createFieldQueries({ data, outbox }),
      ...createFieldSuggestionQueries({ db }),
      ...createMentionQueries({
        mentions: data.mentions,
        richTextFields: data.richTextFields,
      }),
      // Triage's suggestions (docs/plans/triage-suggestions.md) and the
      // handover before a day off (shared/handover.ts): answered later, in
      // slices, so main's thread isn't held.
      ...triageQueries(),
      ...createHandoverQueries({
        issues: data.issues,
        events: inbox.inbox,
        details: data.issueDetails,
        versions: (project) => settings.get('jira.versions')?.[project] ?? [],
        calendar: () =>
          withFeedDaysOff(
            context.stores.get('app.preferences'),
            context.stores.get('calendar.feed').daysOff,
          ),
        me: () => settings.get('jira.account')?.id ?? null,
        person: (id) => people.byId(id),
      }),
      ...createErrorQueries({ errors: context.errors.repository }),
      // The browser bridge's captures: the app's folder, listed for this
      // account's windows as for any other.
      captures: () => ({ data: context.captures.store.list(), syncedAt: null }),
      ...createChangeSetQueries({ repo: inbox.changeSets }),
      // An epic's decision record (docs/plans/decision-record.md).
      ...createDecisionQueries({ decisions: createDecisionRepository(db) }),
      // The Search page's comments and decisions.
      ...createSearchPageQueries({
        search: data.search,
        decisions: createDecisionRepository(db),
      }),
      ...createMcpRequestQueries({
        requests: inbox.requests,
        rules: () => inbox.rules.list(),
      }),
      ...createActivityQueries({
        activity: activity.activity,
        issues: data.issues,
        worklogs: data.worklogs,
        syncState: data.syncState,
        repositories: () => context.stores.get('app.preferences').repositories,
        projects: () => context.stores.get('jira.projects'),
        drafts: createWorklogDraftRepository(db),
        timers: createTimerRepository(db),
        preferences: () => context.stores.get('app.preferences'),
        calendar: () =>
          withFeedDaysOff(
            context.stores.get('app.preferences'),
            context.stores.get('calendar.feed').daysOff,
          ),
        me: () => settings.get('jira.account')?.id ?? null,
      }),
      // Release readiness: the project's issues and Jira's versions.
      ...createReleaseQueries({
        projectPage: coreQueries.projectPage,
        issueList: coreQueries.issueList,
        notes: createReleaseNotesRepository(db),
        allVersions: () => settings.get('jira.versions') ?? {},
        releasedVersions: () => settings.get('jira.releasedVersions') ?? {},
      }),
    };
    const write = createWrite(
      inbox.mutations,
      undo.record,
      (touched) => data.sync.changed(touched),
      context.errors,
    );
    scope.add(
      registerDataIpc(queries, write, data.sync, context.errors, load.read),
    );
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
    registerDecisions(context, { write });
    // Playbooks (docs/plans/playbooks.md › Playbooks).
    registerPlaybooks(context, {
      write,
      issue: (key) => {
        const issue = data.issues.byKeys([key]).get(key);
        return issue
          ? {
              projectKey: issue.projectKey,
              summary: issue.summary,
              status: issue.status,
              assigneeId: issue.assigneeId ?? null,
            }
          : null;
      },
      me: () => settings.get('jira.account')?.id ?? null,
      onChanged: (listener) => data.sync.onChanged(listener),
    });
    // The git watcher: a branch started or merged offers a playbook.
    registerGitWatch(context, {
      issue: (key) => {
        const issue = data.issues.byKeys([key]).get(key);
        return issue ? { summary: issue.summary, type: issue.type } : null;
      },
    });
    // Status routes (docs/plans/playbooks.md › Status routes).
    registerStatusRoutes(context, {
      write,
      graph: createStatusGraph(db),
      issue: (key) => {
        const issue = data.issues.byKeys([key]).get(key);
        return issue
          ? {
              projectKey: issue.projectKey,
              type: issue.type,
              status: issue.status,
            }
          : null;
      },
      directMoves: (key) => data.issueDetails.transitions(key),
    });
    registerTimers(context, {
      write,
      timers: createTimerRepository(db),
      summaries: (keys) =>
        new Map(
          [...data.issues.byKeys(keys)].map(([key, issue]) => [
            key,
            issue.summary,
          ]),
        ),
      onChanged: (listener) => data.sync.onChanged(listener),
      changed: (touched) => data.sync.changed(touched),
      drafts: createWorklogDraftRepository(db),
      worklogs: data.worklogs,
      // The user's latest commit or Jira change on an issue (Activity's
      // signals; worklogs aren't work on it).
      lastSignal: (issueKey, since) => {
        const from = isoDate(new Date(since));
        const to = addDays(isoDate(new Date()), 1);
        const times = queries
          .activity({ from, to })
          .data.signals.filter(
            (signal) =>
              signal.issueKey === issueKey &&
              signal.kind !== 'worklog' &&
              signal.at >= since,
          )
          .map((signal) => signal.at);
        return times.length > 0 ? Math.max(...times) : undefined;
      },
      power: {
        on: (event, listener) =>
          context.scope.on(powerMonitor, event, listener),
        idleSeconds: () => powerMonitor.getSystemIdleTime(),
      },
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
    // Tests' seeds (e2e/helpers.ts `seed`): only in the demo.
    if (DEMO_DIR)
      registerDemoSeed(context, {
        issues: data.issues,
        rules: inbox.rules,
        requests: inbox.requests,
        changed: (touched) => data.sync.changed(touched),
      });
    const mcpTools = createMcpToolset({
      queries,
      mutations: inbox.mutations,
      commands: context.commands,
      stores: context.stores,
      sync: data.sync,
      requests: inbox.requests,
      online: () => net.isOnline(),
      errors: context.errors,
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
