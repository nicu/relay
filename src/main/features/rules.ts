import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog, Notification, powerMonitor } from 'electron';
import type { AssistantTurn } from '../../shared/assistant';
import type { RulesImportPreview } from '../../shared/commands';
import { RULE_SCOPE } from '../../shared/data/queries';
import { topics } from '../../shared/data/topics';
import { ruleStatuses, type Rule } from '../../shared/rules/model';
import type { Preferences } from '../../shared/settings';
import {
  normalizeRule,
  parseRulesFile,
  toRulesFile,
} from '../../shared/rules/normalize';
import type { AppContext } from '../core/context';
import { fetchProjectStatuses } from '../jira/statuses';
import { handleRuleAgent } from '../rules/agent';
import { holdReason, nextRelease, type HeldNotification } from '../rules/hold';
import type { PendingNotification } from '../rules/service';
import type { InboxFeature } from './inbox';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';

/** A project's statuses are read again after this long (they rarely change). */
const STATUSES_FRESH_FOR = 60 * 60_000;
/**
 * The scheduler's longest sleep: a backstop for what moves a slot without
 * telling it (the clock or time zone changing, a timer late after sleep).
 */
const MAX_SLEEP = 60 * 60_000;
/** macOS system sound for Settings → Sound "Subtle". */
const SUBTLE_SOUND = 'Tink';
/** A slot older than this when first noticed was missed while the app was closed. */
const LATE = 2 * 60_000;

/** The latest time at or before `now` that a summary rule's slot comes. */
export function lastSlot(days: number[], at: string, now: number) {
  const [hours, minutes] = at.split(':').map(Number);
  for (let back = 0; back <= 7; back++) {
    const date = new Date(now);
    date.setDate(date.getDate() - back);
    date.setHours(hours, minutes, 0, 0);
    if (days.includes(date.getDay()) && date.getTime() <= now) {
      return date.getTime();
    }
  }
  return null;
}

/** The first time after `now` that a summary rule's slot comes. */
export function nextSlot(days: number[], at: string, now: number) {
  const [hours, minutes] = at.split(':').map(Number);
  for (let ahead = 0; ahead <= 7; ahead++) {
    const date = new Date(now);
    date.setDate(date.getDate() + ahead);
    date.setHours(hours, minutes, 0, 0);
    if (days.includes(date.getDay()) && date.getTime() > now) {
      return date.getTime();
    }
  }
  return null;
}

/**
 * Rules from the outside: dry runs, import and export, the scheduler,
 * desktop notifications, and the statuses the editor offers.
 */
export function registerRules(
  context: AppContext,
  jira: JiraService,
  data: IssueData,
  inbox: InboxFeature,
) {
  const { commands, settings, windows } = context;
  const { sync, issues } = data;
  const { rules, rulesService, statuses, notifications } = inbox;

  // Notifications: at most one per run. One shows itself; several show a
  // summary that opens Inbox. Every one goes into the history
  // at once; Settings decide whether and when it shows (off, sound, quiet
  // hours, digest).
  type Shown = { title: string; body?: string; issueKey?: string };
  const show = (batch: Shown[], summaryTitle?: string) => {
    const prefs = context.stores.get('app.preferences');
    if (prefs.notifyFor === 'off' || batch.length === 0) return;
    if (!Notification.isSupported()) return;
    const single = batch.length === 1 && !summaryTitle ? batch[0] : null;
    const keys = [...new Set(batch.map((n) => n.issueKey).filter(Boolean))];
    const notification = new Notification({
      ...(single
        ? { title: single.title, body: single.body ?? '' }
        : {
            title: summaryTitle ?? `${batch.length} updates`,
            body: keys.slice(0, 4).join(', ') + (keys.length > 4 ? ' …' : ''),
          }),
      silent: prefs.sound === 'off',
      // Default: the system sound; "Subtle": a soft one (macOS).
      ...(prefs.sound === 'subtle' ? { sound: SUBTLE_SOUND } : {}),
    });
    notification.on('click', () => {
      windows.open('main');
      if (single?.issueKey) {
        // Its Inbox item, where the change is.
        void commands.run('issue.peek', { key: single.issueKey });
      } else {
        void commands.run('nav.open', { page: 'needs-me' });
      }
    });
    notification.show();
  };

  // Held ones wait in settings, so a restart doesn't lose them.
  const held = () => settings.get('notifications.held') ?? [];
  const releaseHeld = () => {
    const waiting = held();
    if (waiting.length === 0) return;
    if (holdReason(context.stores.get('app.preferences'), Date.now())) return;
    settings.delete('notifications.held');
    const digest = waiting.some((n) => n.reason === 'digest');
    show(
      waiting,
      waiting.length === 1
        ? undefined
        : digest
          ? `Digest: ${waiting.length} updates`
          : `${waiting.length} updates during quiet hours`,
    );
  };

  inbox.setNotifier((batch: PendingNotification[]) => {
    const at = Date.now();
    notifications.add(batch.map((entry) => ({ ...entry, at, batch: at })));
    sync.changed([topics.notifications()]);
    const prefs = context.stores.get('app.preferences');
    if (prefs.notifyFor === 'off') return;
    const reason = holdReason(prefs, at);
    if (reason) {
      const waiting: HeldNotification[] = batch.map((n) => ({
        at,
        title: n.title,
        body: n.body,
        issueKey: n.issueKey,
        reason,
      }));
      settings.set('notifications.held', [...held(), ...waiting]);
      // The scheduler wakes when the hold may lift.
      setImmediate(wake);
      return;
    }
    show(batch);
  });

  // Statuses per project, for the editor's picker. Jira has no one-call
  // equivalent a regular user may run (statuses/search needs admin; /status
  // lacks company-managed project scope), so each project is read on its
  // own, but only when new or older than STATUSES_FRESH_FOR.
  const statusesFetchedAt = new Map<string, number>();
  sync.register(topics.statuses(), async (stale) => {
    const client = jira.client();
    if (!client) return;
    const stored = new Set(statuses.all().map((p) => p.projectKey));
    const projects = new Set(
      RULE_SCOPE.flatMap((view) => issues.list(view)).map(
        (issue) => issue.projectKey,
      ),
    );
    for (const project of projects) {
      const at = statusesFetchedAt.get(project);
      if (stored.has(project) && at && Date.now() - at < STATUSES_FRESH_FOR)
        continue;
      const rows = await fetchProjectStatuses(client, project);
      if (stale()) return;
      statuses.replaceProject(project, rows);
      statusesFetchedAt.set(project, Date.now());
    }
  });

  // The projects come from the issue lists, so a list change can bring new
  // ones (or the first ones, after Clear data): fetch again then, past the
  // topic's freshness window. Projects read within the hour are skipped, so
  // this is cheap. A change during a fetch runs one more after it.
  let fetchingStatuses: Promise<void> | undefined;
  let fetchAgain = false;
  const refreshStatuses = () => {
    if (fetchingStatuses) {
      fetchAgain = true;
      return;
    }
    fetchingStatuses = sync
      .refresh(topics.statuses(), { force: true })
      .finally(() => {
        fetchingStatuses = undefined;
        if (fetchAgain) {
          fetchAgain = false;
          refreshStatuses();
        }
      });
  };
  sync.onChanged((changed) => {
    if (changed.some((t) => t.startsWith('list:') || t === topics.inbox()))
      refreshStatuses();
  });
  // Time logged in the app (each worklog write announces its week) or
  // brought from Jira by a worklogs sync: day rules (and state rules) are
  // re-checked at once, silently, so a day that no longer holds leaves
  // Inbox and one that starts to hold shows (docs/rules.md › Model).
  const holdingNow = () =>
    rules
      .matches()
      .filter((m) => m.active)
      .map((m) => `${m.ruleId}:${m.subject}`)
      .sort()
      .join();
  sync.onChanged((changed) => {
    if (!changed.some((t) => t.startsWith('worklogs:'))) return;
    const before = holdingNow();
    rulesService.recheckState();
    if (holdingNow() !== before) sync.changed([topics.inbox()]);
  });
  // None stored while issues are (an earlier fetch ran before the lists
  // arrived): fetch now rather than waiting for the next list change.
  if (statuses.all().length === 0) refreshStatuses();

  // A dry run of every kind over the stored data (MCP `rules_run`): nothing
  // is stored, nothing notifies. Applying is Re-check Inbox.
  commands.handle('rules.run', (params) => {
    const result = rulesService.run({
      trigger: 'check',
      source: 'manual',
      dryRun: true,
      only: params?.ruleIds,
      issueKeys: params?.issueKeys,
      // The stored changes aren't new: the Assistant wouldn't draft.
      noDrafts: 'Not on a manual run: those changes aren’t new',
      // Change rules look at the events stored for the selection.
      events: inbox.inbox
        .events()
        .filter(
          (e) => !params?.issueKeys || params.issueKeys.includes(e.issueKey),
        ),
    });
    if (!result) throw new Error('Connect to Jira to run rules.');
    return result;
  });

  // What saving a rule list would move in Inbox (docs/rules.md › Saving:
  // stored changes). Not connected: nothing would.
  commands.handle('rules.saveImpact', (params) =>
    rulesService.saveImpact(
      Array.isArray(params?.rules)
        ? params.rules.flatMap((raw) => normalizeRule(raw) ?? [])
        : undefined,
    ),
  );

  // The rule tools: find a status, draft and check a rule (the editor's
  // Heads-up too).
  handleRuleAgent(commands, {
    rules,
    statuses,
    examine: (draft, replaces) =>
      rulesService.examine({ draft, replaces }, statuses.all()),
  });

  const focused = () => BrowserWindow.getFocusedWindow() ?? undefined;

  commands.handle('rules.export', async (params) => {
    const all = rules.list();
    const chosen = params?.ids
      ? all.filter((r) => params.ids?.includes(r.id))
      : all;
    if (chosen.length === 0) return;
    const name =
      chosen.length === 1
        ? `${chosen[0].name.replace(/[^\w -]+/g, '').trim() || 'rule'}.json`
        : 'relay-rules.json';
    const options = {
      defaultPath: name,
      filters: [{ name: 'Rules', extensions: ['json'] }],
    };
    const window = focused();
    const { canceled, filePath } = window
      ? await dialog.showSaveDialog(window, options)
      : await dialog.showSaveDialog(options);
    if (canceled || !filePath) return;
    await writeFile(
      filePath,
      `${JSON.stringify(toRulesFile(chosen), null, 2)}\n`,
    );
  });

  commands.handle(
    'rules.readImport',
    async (): Promise<RulesImportPreview | null> => {
      const options = {
        properties: ['openFile' as const],
        filters: [{ name: 'Rules', extensions: ['json'] }],
      };
      const window = focused();
      const { canceled, filePaths } = window
        ? await dialog.showOpenDialog(window, options)
        : await dialog.showOpenDialog(options);
      if (canceled || !filePaths[0]) return null;
      const incoming = parseRulesFile(await readFile(filePaths[0], 'utf8'));
      const current = new Map(rules.list().map((rule) => [rule.id, rule]));
      const known = statuses.all().flatMap((p) => p.statuses);
      const strip = (rule: Rule) =>
        JSON.stringify({ ...rule, builtIn: undefined });
      return {
        fileName: path.basename(filePaths[0]),
        entries: incoming.map((rule) => {
          const existing = current.get(rule.id);
          return {
            rule,
            state: !existing
              ? 'new'
              : strip(existing) === strip(rule)
                ? 'unchanged'
                : 'replaces',
            unknownStatuses:
              known.length === 0
                ? []
                : [
                    ...new Set(
                      ruleStatuses(rule)
                        .filter(
                          (s) =>
                            !known.some(
                              (k) =>
                                k.id === s.id ||
                                k.name.toLowerCase() === s.name.toLowerCase(),
                            ),
                        )
                        .map((s) => s.name),
                    ),
                  ],
          };
        }),
      };
    },
  );

  // The scheduler: due summary rules run together; slots missed while the
  // app was closed (or the computer slept) merge into one catch-up run.
  const tick = () => {
    if (!settings.get('jira.account')) return;
    const now = Date.now();
    const stored = settings.get('rules.lastScheduled') ?? {};
    const last = { ...stored };
    const due: string[] = [];
    let late = false;
    const list = rules.list();
    // Forget deleted rules.
    for (const id of Object.keys(last)) {
      if (!list.some((rule) => rule.id === id)) delete last[id];
    }
    for (const rule of list) {
      // A rule turned off starts again from its next slot, not a catch-up.
      if (!rule.enabled) {
        if (last[rule.id] !== undefined) last[rule.id] = now;
        continue;
      }
      const { when } = rule;
      if (when.kind !== 'summary') {
        delete last[rule.id];
        continue;
      }
      const slot = lastSlot(when.days, when.at, now);
      if (slot === null) continue;
      if (last[rule.id] === undefined) {
        // A rule seen for the first time starts from its next slot.
        last[rule.id] = now;
      } else if (slot > last[rule.id]) {
        due.push(rule.id);
        if (now - slot > LATE) late = true;
        last[rule.id] = now;
      }
    }
    if (JSON.stringify(last) !== JSON.stringify(stored)) {
      settings.set('rules.lastScheduled', last);
    }
    if (due.length === 0) return;
    rulesService.run({
      trigger: 'schedule',
      source: late ? 'catch-up' : 'schedule',
      dryRun: false,
      only: due,
    });
    sync.changed([topics.rules(), topics.inbox()]);
  };
  // One timer, set for the next thing due: the earliest summary slot, or
  // the moment held notifications may show. Waking, the system resuming or
  // unlocking, and rules, preferences or the connection changing all check
  // what is due now and set it again.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    clearTimeout(timer);
    tick();
    releaseHeld();
    const now = Date.now();
    let next = now + MAX_SLEEP;
    for (const rule of rules.list()) {
      if (!rule.enabled || rule.when.kind !== 'summary') continue;
      const slot = nextSlot(rule.when.days, rule.when.at, now);
      if (slot !== null) next = Math.min(next, slot);
    }
    if (held().length > 0) {
      const release = nextRelease(context.stores.get('app.preferences'), now);
      if (release !== null) next = Math.min(next, release);
    }
    timer = setTimeout(wake, next - now);
  };
  wake();
  powerMonitor.on('resume', wake);
  powerMonitor.on('unlock-screen', wake);
  // Deferred: a scheduled run itself announces `rules`.
  sync.onChanged((changed) => {
    if (changed.includes(topics.rules())) setImmediate(wake);
  });

  // Ask the Assistant (docs/rules.md): a run's requests queue in the
  // background through the Assistant's own command, no window needed.
  rulesService.onDrafts((requests) => {
    for (const request of requests) {
      void commands
        .run('assistant.runRecipe', {
          recipeId: request.recipeId,
          ...(request.issueKey ? { issueKey: request.issueKey } : {}),
          ...(request.scope ? { scope: request.scope } : {}),
          origin: request.origin,
        })
        .catch((error: unknown) =>
          console.warn(
            `Rule ${request.ruleId}: the Assistant couldn’t start “${request.recipeName}”`,
            error,
          ),
        );
    }
  });

  // A rule's turn that finished becomes an Inbox item (its draft to review,
  // or why it failed). Turns are live state: each is looked at once.
  const reviewed = new Set<string>();
  const reviewTurns = (turns: Record<string, AssistantTurn> | undefined) => {
    let added = false;
    for (const turn of Object.values(turns ?? {})) {
      if (reviewed.has(turn.id) || turn.origin.kind === 'app') continue;
      if (turn.state === 'queued' || turn.state === 'running') continue;
      reviewed.add(turn.id);
      if (rulesService.reviewTurn(turn)) added = true;
    }
    if (added) sync.changed([topics.inbox(), topics.notifications()]);
  };

  // The draft posted, saved or discarded (or its conversation deleted):
  // its item leaves Inbox.
  const resolveReviews = () => {
    if (rulesService.resolveReviews()) sync.changed([topics.inbox()]);
  };
  sync.onChanged((changed) => {
    if (changed.includes(topics.conversations())) resolveReviews();
  });
  resolveReviews();

  context.stores.subscribe((id, value) => {
    if (id === 'assistant.turns') {
      reviewTurns(value as Record<string, AssistantTurn>);
      return;
    }
    // Signed in or out: the scheduler starts or stops.
    if (id === 'jira.connection') wake();
    if (id !== 'app.preferences') return;
    // Notifications turned off: what was waiting is only kept in history.
    if ((value as Preferences).notifyFor === 'off') {
      settings.delete('notifications.held');
    }
    // Quiet hours or the digest may have just changed or been turned off.
    wake();
  });
}
