import {
  absentDownload,
  CATALOG_MODELS,
  type ModelDownloads,
} from '../shared/builtin-models';
import { NO_CALENDAR_FEED, normalizeWeekDisplay } from '../shared/calendar';
import { CODE_INDEX_IDLE } from '../shared/code/types';
import { normalizeInboxDisplay } from '../shared/data/inbox';
import { KNOWLEDGE_IDLE } from '../shared/knowledge/api';
import { DEFAULT_PREFERENCES } from '../shared/settings';
import type { StoreId, StoreMap } from '../shared/stores';
import { EMPTY_TABS } from '../shared/tabs';

/** Each store as main defines it at startup, signed in to a demo account. */
export const STORE_DEFAULTS = (): Partial<{ [K in StoreId]: StoreMap[K] }> => ({
  'app.theme': 'system',
  'app.page': null,
  'app.place': null,
  'app.preferences': DEFAULT_PREFERENCES,
  'calendar.feed': NO_CALENDAR_FEED,
  'plugins.list': [],
  'jira.connection': {
    status: 'connected',
    account: { id: 'me', name: 'Alex Morgan' },
    site: { name: 'Demo', url: 'https://demo.atlassian.net' },
  } as never,
  'jira.projects': ['APP'],
  'jira.projectList': [],
  'projects.followed': ['APP'],
  'setup.flow': null,
  'jira.siteFields': { points: true, startDate: true },
  'issues.display': { defaults: {}, views: {} } as never,
  'issues.filters': {} as never,
  'issues.fetchEverything': { running: false, phase: 'details' } as never,
  'issues.tabs': { ...EMPTY_TABS, issues: {} } as never,
  'issues.preview': null,
  'week.display': normalizeWeekDisplay(undefined),
  'activity.scan': { state: 'idle' } as never,
  'inbox.display': normalizeInboxDisplay(undefined),
  'app.undo': { canUndo: false, canRedo: false },
  'app.update': { state: 'idle', version: '1.0.0' } as never,
  'app.toast': null,
  'issues.renamed': { seq: 0, recent: [] },
  'assistant.turns': {},
  'knowledge.status': KNOWLEDGE_IDLE,
  'code.status': CODE_INDEX_IDLE,
  'assistant.models': Object.fromEntries(
    CATALOG_MODELS.map((model) => [model.id, absentDownload(model)]),
  ) as ModelDownloads,
});
