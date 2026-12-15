import type { Playbook } from '../../shared/playbooks';
import type { PluginSettingValues } from '../../shared/plugins/settings';
import type { OffScreen } from '../../shared/off-screen';
import type { BranchSnapshot } from '../../shared/git-branches';
import type { FeedDayOff, WeekDisplay } from '../../shared/calendar';
import type { InboxDisplay } from '../../shared/data/inbox';
import type { IssueDisplayState } from '../../shared/issue-display';
import type { JiraAccount, JiraSite } from '../../shared/jira-connection';
import type { Place } from '../../shared/place';
import type { Preferences } from '../../shared/settings';
import type { TabsByOwner } from '../../shared/tabs';
import type { ThemePreference } from '../../shared/window-frame';
import type { HeldNotification } from '../rules/hold';
import type { IssueLinkType } from '../../shared/data/models';
import type { FiltersByView } from '../../shared/issue-filters';
import type {
  IssueTypeRef,
  KeptPause,
  PriorityRef,
  SiteField,
  VersionRef,
} from '../../shared/jira-site';
import type { SprintRef } from '../../shared/sprints';
import type { ProjectArrangement, ProjectRef } from '../../shared/projects';
import type { SetupStepId } from '../../shared/setup';
import type { ViewStates } from '../../shared/view-state';
import type { Database } from './database';
import type { Placement } from '../windows/placement';

/** Every non-secret setting the app persists, with its type. */
export interface SettingsMap {
  'app.theme': ThemePreference;
  /** Where the main window was when it closed (windows/placement.ts). */
  'app.windowPlacement': Placement;
  /** Light, dark or the system's, as this account shows it (features/app.ts). */
  'account.theme': ThemePreference;
  /** The next draft issue's number (`D-<n>`, shared/new-issue.ts): never reused. */
  'drafts.next': number;
  /**
   * The app-wide preferences, in userData/app.db (`PREFERENCE_SCOPE`). An
   * account's database may still hold the whole set from before accounts
   * kept their own: read once to fill `account.preferences`.
   */
  'app.preferences': Partial<Preferences>;
  /** This account's own preferences (`PREFERENCE_SCOPE`), in its database. */
  'account.preferences': Partial<Preferences>;
  'jira.email': string;
  /** Jira's rate-limit pause, over restarts (jira/rate-limit.ts). */
  'jira.pause': KeptPause;
  /** How the app signs in: the browser (OAuth) or an API token (absent: token). */
  'jira.auth': 'oauth' | 'token';
  'jira.site': JiraSite;
  'jira.account': JiraAccount;
  /**
   * How far back Fetch everything's Older issues got: the `updated` (epoch
   * ms) of the oldest batch it finished, or `all` once none are left.
   */
  'offline.olderBefore': number | 'all';
  /** The site's priorities, for the priority menu offline (jira/issue-edits.ts). */
  'jira.priorities': PriorityRef[];
  /** The site's issue link types, for the link menu offline (jira/issue-links.ts). */
  'jira.linkTypes': IssueLinkType[];
  /** Each project's issue types for new issues, for the form offline. */
  'jira.issueTypes': Record<string, IssueTypeRef[]>;
  /**
   * Who Jira assigns a project's new issues to when none is named (its lead,
   * when its default assignee is the lead; else null), by project key.
   */
  'jira.defaultAssignees': Record<string, JiraAccount | null>;
  /**
   * The site's custom fields (story points, sprint, start date, test
   * steps are found among them by name), read again once a day.
   */
  'jira.fields': SiteField[];
  /**
   * The fields each project's edit screen turned down (shared/off-screen.ts),
   * forgotten on Refresh Everything so a screen given one is tried again.
   */
  'jira.offScreen': OffScreen;
  /**
   * The keys of the projects the user can browse and when they were read
   * (at sign-in, then weekly or on Refresh Everything): a key is asked of
   * Jira, or linked, only when its project is one of them. `projects` names
   * them (absent when read by an earlier version: read again).
   */
  'jira.projects': { keys: string[]; readAt: number; projects?: ProjectRef[] };
  /** Setup steps the user skipped, not offered again on their own. */
  'setup.skipped': SetupStepId[];
  /** Each project's unreleased versions, for the fix versions menu offline. */
  'jira.versions': Record<string, VersionRef[]>;
  /**
   * Each project's latest released versions with their dates (the newest
   * first, `RELEASED_KEPT` of them, and each open line's highest): the
   * Releases page's Recent.
   */
  'jira.releasedVersions': Record<string, VersionRef[]>;
  /** Each project's open sprints, for the sprint menu offline. */
  'jira.sprints': Record<string, SprintRef[]>;
  'issues.display': IssueDisplayState;
  /** Projects pinned and hidden (store `projects.arrangement`). */
  'projects.arrangement': ProjectArrangement;
  /** Each issue view's filters (store `issues.filters`). */
  'issues.filters': FiltersByView;
  /** Each account's tabs (shared/tabs.ts), by `ownerKey`. */
  tabs: TabsByOwner;
  /** Issue tabs as saved before tabs held any page: migrated once, then gone. */
  'issues.tabs': unknown;
  /** Where the main window was: page, open item (shared/place.ts). */
  'app.place': Place;
  'week.display': WeekDisplay;
  /** The calendar feed's out-of-office days as last read, and when. */
  'calendar.feed': { daysOff: FeedDayOff[]; readAt: number };
  /** The demo's own day off (`placeDemoDayOff`): moved on at every launch. */
  'demo.dayOff': string;
  'inbox.display': InboxDisplay;
  /** How each view shows (store `views`, shared/view-state.ts). */
  views: ViewStates;
  /** Chats whose status bar tab was closed with × (store `assistant.closedRuns`). */
  'assistant.closedRuns': readonly string[];
  /** Upgrades to the built-in rules already applied (rules/service.ts). */
  'rules.upgrades': string[];
  /** When each schedule rule last ran (epoch ms), by rule id. */
  'rules.lastScheduled': Record<string, number>;
  /** The newest version a found-update toast was shown for (once each). */
  'updates.announced': string;
  /** Notifications waiting for quiet hours or the digest to end. */
  'notifications.held': HeldNotification[];
  /** Timers' suggested ends already told (`<entry id>@<at>`), so none is told twice. */
  'timers.told': string[];
  /** Each linked repository's branches at the git watcher's last read, by repository id. */
  'git.branches': Record<string, BranchSnapshot[]>;
  /** The account's playbooks; none: the starters (docs/plans/playbooks.md › Playbooks). */
  playbooks: Playbook[];
  /**
   * Each plugin's settings, by plugin id: app.db's, or an account's own for
   * a plugin whose `settingsScope` is `workspace` (docs/plugins.md › Settings).
   */
  'plugins.settings': Record<string, PluginSettingValues>;
  /** What each plugin keeps of its own (`relay.data`), by plugin id, then key: where its settings are. */
  'plugins.data': Record<string, Record<string, unknown>>;
}

export type SettingKey = keyof SettingsMap;

export interface Settings {
  get<K extends SettingKey>(key: K): SettingsMap[K] | undefined;
  set<K extends SettingKey>(key: K, value: SettingsMap[K]): void;
  delete(key: SettingKey): void;
  /** Deletes every setting (sign out and remove all data). */
  clear(): void;
}

export function createSettings(db: Database): Settings {
  const select = db.prepare('SELECT value FROM settings WHERE key = ?');
  const upsert = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  );
  const remove = db.prepare('DELETE FROM settings WHERE key = ?');

  return {
    get(key) {
      const row = select.get(key) as { value: string } | undefined;
      return row ? JSON.parse(row.value) : undefined;
    },
    set(key, value) {
      upsert.run(key, JSON.stringify(value));
    },
    delete(key) {
      remove.run(key);
    },
    clear() {
      db.exec('DELETE FROM settings');
    },
  };
}
