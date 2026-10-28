// Text analysis in main (docs/plans/text-analysis.md): the vocabulary built
// from the stored issues, the `text_analyses` cache, and the user's side of
// every input (Settings › Region, who they are). Jira comment events are
// analysed by the inbox sync; descriptions here, whenever an issue's
// details are stored; mail by features/mail-analysis.ts.

import type { AnalysisInput, DateOrder } from '../../shared/analysis';
import type { Topic } from '../../shared/data/topics';
import {
  createAnalysisService,
  type AnalysisService,
} from '../analysis/service';
import { hostOf } from '../analysis/vocabulary';
import type { AppContext } from '../core/context';
import { createAnalysisRepository } from '../db/analyses';
import type { IssueData } from './issues';

/** The user's side of an analysis input: when, where and who they are. */
export type AnalysisContext = Pick<
  AnalysisInput,
  'timeZone' | 'workingDays' | 'dateOrder' | 'me'
>;

export interface AnalysisFeature {
  service: AnalysisService;
  /** The user's zone, working days, date order and names, as now. */
  context(): AnalysisContext;
}

/** `3/11` as the system's locale writes dates: day first, or month first. */
function systemDateOrder(): DateOrder {
  const parts = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'numeric',
  }).formatToParts(new Date(2026, 10, 3));
  const day = parts.findIndex((p) => p.type === 'day');
  const month = parts.findIndex((p) => p.type === 'month');
  return day >= 0 && month >= 0 && month < day ? 'mdy' : 'dmy';
}

/** "Ana Lee", and "Ana" when the name has more than one word. */
export const namesOf = (name: string | undefined) => {
  const full = name?.trim();
  if (!full) return [];
  const first = full.split(/\s+/)[0];
  return first !== full ? [full, first] : [full];
};

/** Descriptions analysed per turn of the event loop. */
const DESCRIPTIONS_PER_TICK = 20;

/** Issue topics whose details may have a new description. */
const issueKeyOf = (topic: Topic) =>
  topic.startsWith('issue:') ? topic.slice('issue:'.length) : null;

export function registerAnalysis(
  context: AppContext,
  data: Pick<IssueData, 'search' | 'issues' | 'issueDetails' | 'sync'>,
): AnalysisFeature {
  const { db, stores, settings } = context;
  const service = createAnalysisService({
    analyses: createAnalysisRepository(db),
    search: data.search,
    site: () => ({
      projectKeys: stores.get('jira.projects'),
      host: hostOf(settings.get('jira.site')?.url),
    }),
  });

  const analysisContext = (): AnalysisContext => {
    const account = settings.get('jira.account');
    return {
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      workingDays: stores.get('app.preferences').workingDays,
      dateOrder: systemDateOrder(),
      me: {
        names: namesOf(account?.name),
        emails: [],
        ...(account?.id ? { accountId: account.id } : {}),
      },
    };
  };

  /** A stored description, analysed for its references and keywords. */
  const description = (key: string) => {
    const details = data.issueDetails.details(key);
    const issue = data.issues.byKeys([key]).get(key);
    if (!details || !issue) return;
    if (!details.description.trim()) {
      service.drop('description', [key]);
      return;
    }
    service.analyse('description', key, {
      kind: 'description',
      text: details.description,
      subject: issue.summary,
      sentAt: issue.createdAt,
      ...analysisContext(),
    });
  };

  // Descriptions wait their turn a few at a time, so storing a thousand
  // issues' details (Fetch everything) never holds main up at once.
  const queued = new Set<string>();
  let draining = false;
  const drain = () => {
    draining = false;
    const batch = [...queued].slice(0, DESCRIPTIONS_PER_TICK);
    for (const key of batch) {
      queued.delete(key);
      try {
        description(key);
      } catch (error) {
        console.error('Could not analyse a description:', error);
      }
    }
    if (queued.size > 0) schedule();
  };
  const schedule = () => {
    if (draining) return;
    draining = true;
    setImmediate(drain);
  };

  // Issues came or changed: the vocabulary is built again when next read.
  // An issue's details stored: its description is read again (the cache
  // keeps it when nothing changed).
  data.sync.onChanged((changed) => {
    if (
      changed.some(
        (t) => t.startsWith('list:') || t.startsWith('issue:') || t === 'inbox',
      )
    ) {
      service.invalidate();
    }
    for (const topic of changed) {
      const key = issueKeyOf(topic);
      if (key) queued.add(key);
    }
    if (queued.size > 0) schedule();
  });
  stores.subscribe((id) => {
    if (id === 'jira.projects') service.invalidate();
  });

  return { service, context: analysisContext };
}
