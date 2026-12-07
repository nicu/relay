import { isApiError } from 'jira.js';
import { inKnownProject } from '../../shared/issue-key';
import type { RichTextField } from '../../shared/rich-fields';
import type { IssueLinkType } from '../../shared/data/models';
import type { JiraAccount } from '../../shared/jira-connection';
import type { IssueRepository } from '../db/issues';
import type { Settings } from '../db/settings';
import {
  fetchCustomFields,
  findSprintField,
  findStartDateField,
  findStoryPointsFields,
  findTestStepsField,
  isOfflineError,
  type JiraClient,
  type SiteField,
} from '../jira';
import { findRichTextFields } from '../jira/fields';
import { fetchIssueTypes } from '../jira/issue-create';
import {
  fetchProjectVersions,
  fetchPriorities,
  type PriorityRef,
  type VersionRef,
} from '../jira/issue-edits';
import { fetchLinkTypes } from '../jira/issue-links';
import { fetchDefaultAssignee, fetchProjects } from '../jira/projects';
import { fetchOpenSprints, openSprints, type SprintRef } from '../jira/sprints';
import { errorMessage } from '../../shared/errors';
import { errorRefs, type ErrorRecorder } from '../errors/log';
import type { ClientSource, Stores } from './deps';
import { isWithin } from './engine';
import { CachedFailure, DAY, HOUR, type ReadCache } from './read-cache';

/** Versions and sprints, for their menus. */
const MENU_FRESH_FOR = HOUR;
/** How long the project list is used before it's read again. */
const PROJECTS_FRESH_FOR = 7 * 24 * 60 * 60_000;

interface SiteDeps {
  client: ClientSource;
  online: () => boolean;
  settings: Settings;
  stores: Stores;
  issues: IssueRepository;
  cache: ReadCache;
  errors: ErrorRecorder;
}

/** What isn't the user's to see: not asked again for the window. */
const UNSEEN = new Set([403, 404]);

/**
 * How one of the site's reads went, for `.then(...settled(errors, what))`:
 * what Jira just refused is recorded (a failure from the cache was recorded
 * then, and offline isn't one), and the next read that works resolves it.
 */
const settled = (errors: ErrorRecorder, what: string) => {
  const ref = errorRefs.site(what);
  return [
    () => errors.recovered(ref),
    (error: unknown) => {
      if (isOfflineError(error) || error instanceof CachedFailure) return;
      errors.record({
        source: 'sync',
        command: `site ${what}`,
        message: `The site’s ${what} couldn’t be read: ${errorMessage(error)}`,
        ref,
      });
    },
  ] as const;
};

export type SiteData = ReturnType<typeof createSiteData>;

/**
 * What's particular to the Jira site, as opposed to its issues: its custom
 * fields, projects, priorities, link types, issue types, sprints and versions.
 * Each is kept for offline, and a failed read keeps what was kept. (Project
 * statuses are read by the `statuses` topic, features/rules.ts.)
 */
export function createSiteData(deps: SiteDeps) {
  const fields = siteFields(deps);
  return { ...fields, ...siteChoices(deps, fields) };
}

/** Throws once `jira` isn't the client any more: it stores nothing then. */
const stillIn = (client: ClientSource, jira: JiraClient) => {
  if (client() !== jira) throw new Error('Signed out.');
};

/** The site's custom fields and projects, and what's found among them. */
function siteFields({
  settings,
  stores,
  issues,
  client,
  cache,
  errors,
}: SiteDeps) {
  // The site's custom fields: kept (`jira.fields`) so points, sprint and
  // start date work offline from the start, and read again once a day,
  // restarts or not.
  // Settings shows their names (the testing instructions picker), so
  // it hears when they arrive, whichever sync looked them up.
  let fields: SiteField[] | undefined = settings.get('jira.fields');
  // Taken up by this connection: kept ones count while they hold.
  let fieldsRead = fields !== undefined && cache.holds('fields', DAY);

  const testStepsField = () =>
    stores.get('app.preferences').testField ??
    (fields ? findTestStepsField(fields) : null);
  const sprintField = () => (fields ? findSprintField(fields) : null);
  const storyPointFields = () => (fields ? findStoryPointsFields(fields) : []);
  const startDateField = () => (fields ? findStartDateField(fields) : null);
  const richTextFields = (): RichTextField[] =>
    fields ? findRichTextFields(fields) : [];
  // What the menus offer: the fields the site has, whenever they're read.
  const shown = () => ({
    points: storyPointFields().length > 0,
    startDate: startDateField() !== null,
    offScreen: settings.get('jira.offScreen') ?? {},
  });

  // The project keys are checked against: read at sign-in, then when a
  // week old or on Refresh Everything; a failure keeps the stored ones.
  stores.define('jira.projects', settings.get('jira.projects')?.keys ?? []);
  stores.define(
    'jira.projectList',
    settings.get('jira.projects')?.projects ?? null,
  );
  stores.define('jira.siteFields', shown());

  const loadProjects = async (jira: JiraClient, { force = false } = {}) => {
    const kept = settings.get('jira.projects');
    if (!force && kept?.projects && isWithin(kept.readAt, PROJECTS_FRESH_FOR)) {
      // Signed in again: the kept ones, which signing out took off the store.
      if (stores.get('jira.projects').join() !== kept.keys.join()) {
        stores.set('jira.projects', kept.keys);
        stores.set('jira.projectList', kept.projects);
      }
      return;
    }
    // What was read holds by its own time above; a failure by the cache's.
    await cache
      .read('projects', { window: 0, forced: force }, async () => {
        const projects = await fetchProjects(jira);
        stillIn(client, jira);
        const keys = projects.map((project) => project.key);
        settings.set('jira.projects', { keys, readAt: Date.now(), projects });
        // Only a change: what follows it looks for projects never read.
        if (keys.join() !== stores.get('jira.projects').join())
          stores.set('jira.projects', keys);
        stores.set('jira.projectList', projects);
      })
      .then(...settled(errors, 'projects'));
  };

  // The priority menu's choices, kept for offline; a failure keeps the
  // stored ones.
  const readPriorities = (jira: JiraClient, forced = false) =>
    cache
      .read(
        'priorities',
        {
          window: DAY,
          forced,
          valid: () => settings.get('jira.priorities') !== undefined,
        },
        async () => {
          const priorities = await fetchPriorities(jira);
          stillIn(client, jira);
          settings.set('jira.priorities', priorities);
        },
      )
      .then(...settled(errors, 'priorities'));
  // The link menu's choices, likewise.
  const readLinkTypes = (jira: JiraClient, forced: boolean) =>
    cache
      .read(
        'linkTypes',
        {
          window: DAY,
          forced,
          valid: () => settings.get('jira.linkTypes') !== undefined,
        },
        async () => {
          const linkTypes = await fetchLinkTypes(jira);
          stillIn(client, jira);
          settings.set('jira.linkTypes', linkTypes);
        },
      )
      .then(...settled(errors, 'link types'));

  // Disconnecting forgets the site's setup; the next connection reads it again.
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    if ((value as { status: string }).status !== 'start') return;
    fields = undefined;
    fieldsRead = false;
    stores.set('jira.projects', []);
    stores.set('jira.projectList', null);
    stores.set('jira.siteFields', shown());
  });

  const loadFields = async (jira: JiraClient, { force = false } = {}) => {
    if (!force && fieldsRead && cache.holds('fields', DAY)) return;
    let fetched = false;
    try {
      await cache.read(
        'fields',
        {
          window: DAY,
          forced: force,
          valid: () => settings.get('jira.fields') !== undefined,
        },
        async () => {
          fetched = true;
          // Refresh Everything: a screen given a field since is tried again.
          if (force) settings.delete('jira.offScreen');
          const [read] = await Promise.all([
            fetchCustomFields(jira),
            readPriorities(jira, force),
            readLinkTypes(jira, force),
            loadProjects(jira, { force }),
          ]);
          stillIn(client, jira);
          fields = read;
          fieldsRead = true;
          settings.set('jira.fields', read);
          stores.set('jira.siteFields', shown());
        },
      );
      settled(errors, 'fields')[0]();
    } catch (error) {
      settled(errors, 'fields')[1](error);
      return;
    }
    if (fetched || fieldsRead) return;
    // Signed in again with the kept ones still holding: they're this
    // connection's too, and so are the kept projects.
    fields = settings.get('jira.fields');
    fieldsRead = true;
    stores.set('jira.siteFields', shown());
    await loadProjects(jira);
  };

  return {
    loadFields,
    loadProjects,
    readPriorities,
    /** Looks up the site's custom fields, once per connection. */
    loadFieldsNow: async () => {
      const jira = client();
      if (jira) await loadFields(jira);
    },
    /** Whether the site's fields are known, read now or kept. */
    fieldsKnown: () => fields !== undefined,
    /** The site's custom fields, once looked up (empty until then). */
    customFields: (): SiteField[] => fields ?? [],
    testStepsField,
    sprintField,
    storyPointFields,
    startDateField,
    richTextFields,
    richFieldIds: () => richTextFields().map((field) => field.id),
    /**
     * Custom fields issue searches request so they land in `raw` (test
     * steps, sprint), once the site's fields are looked up.
     */
    extraIssueFields: () => [
      ...[testStepsField(), sprintField(), startDateField()].filter(
        (field): field is string => field !== null,
      ),
      ...storyPointFields(),
    ],
    /** What a custom field is called in the list of changes ("Points"). */
    fieldName: (id: string) => {
      if (id === startDateField()) return 'Start date';
      if (storyPointFields().includes(id)) return 'Points';
      if (id === sprintField()) return 'Sprint';
      return fields?.find((field) => field.id === id)?.name ?? null;
    },
    /**
     * The story points field an issue uses: one its payload has, else the
     * site's first; null until the site's fields are looked up.
     */
    pointsField: (key: string) => {
      const candidates = storyPointFields();
      return issues.firstField(key, candidates) ?? candidates[0] ?? null;
    },
    /**
     * A key-shaped word (`UVX-0750749` in a member's id) is asked of Jira
     * only when its project exists, or the issue is stored; with no project
     * list yet, the pattern alone decides.
     */
    knownKey: (key: string) =>
      issues.has(key) || inKnownProject(key, stores.get('jira.projects')),
  };
}

/** What the menus and the New issue form offer, kept for offline. */
function siteChoices(
  { settings, issues, client, online, cache, errors }: SiteDeps,
  {
    sprintField,
    readPriorities,
  }: Pick<ReturnType<typeof siteFields>, 'sprintField' | 'readPriorities'>,
) {
  // The sprint menu's choices: a project's open sprints as last looked up
  // (kept for offline), and those its stored issues are in.
  const sprints = (projectKey: string): SprintRef[] => {
    const field = sprintField();
    const kept = settings.get('jira.sprints')?.[projectKey] ?? [];
    return openSprints([
      ...kept.map((sprint) => ({
        id: sprint.sprintId,
        name: sprint.name,
        state: sprint.state,
      })),
      ...(field ? issues.itemsOf(projectKey, field) : []),
    ]);
  };
  const refreshSprints = async (projectKey: string) => {
    const jira = client();
    const field = sprintField();
    if (!jira || !field || !online()) return;
    await cache
      .read(
        `sprints:${projectKey}`,
        {
          window: MENU_FRESH_FOR,
          valid: () => !!settings.get('jira.sprints')?.[projectKey],
        },
        async () => {
          const fetched = await fetchOpenSprints(jira, projectKey, field);
          stillIn(client, jira);
          settings.set('jira.sprints', {
            ...settings.get('jira.sprints'),
            [projectKey]: fetched,
          });
        },
      )
      .then(...settled(errors, `sprints of ${projectKey}`));
  };

  // The fix versions menu's choices: a project's unreleased versions as
  // last looked up (kept for offline), then any its stored issues have.
  /** Who Jira gives a project's new issues to when none is named, as last read. */
  const defaultAssignee = (projectKey: string): JiraAccount | null =>
    settings.get('jira.defaultAssignees')?.[projectKey] ?? null;
  const versions = (projectKey: string): VersionRef[] => {
    const kept = settings.get('jira.versions')?.[projectKey] ?? [];
    const seen = new Set(kept.map((v) => v.versionId));
    const stored = issues.itemsOf(projectKey, 'fixVersions').flatMap((item) => {
      const version = item as { id?: string; name?: string };
      if (!version.id || seen.has(version.id)) return [];
      seen.add(version.id);
      return [{ versionId: version.id, name: version.name ?? version.id }];
    });
    return [...kept, ...stored];
  };
  /**
   * Reads and stores one project's versions unless read within the hour or
   * failed within Sync every; throws what Jira answered, except that they
   * aren't the user's to see, which holds as an answer does. True when
   * Jira sent them now.
   */
  const readVersions = async (projectKey: string, { forced = false } = {}) => {
    const jira = client();
    if (!jira) return false;
    let fetched = false;
    await cache.read<{ unseen?: true } | undefined>(
      `versions:${projectKey}`,
      {
        window: MENU_FRESH_FOR,
        forced,
        valid: (read) =>
          !!read?.unseen || !!settings.get('jira.versions')?.[projectKey],
      },
      async () => {
        try {
          const { open, released } = await fetchProjectVersions(
            jira,
            projectKey,
          );
          stillIn(client, jira);
          fetched = true;
          settings.set('jira.versions', {
            ...settings.get('jira.versions'),
            [projectKey]: open,
          });
          settings.set('jira.releasedVersions', {
            ...settings.get('jira.releasedVersions'),
            [projectKey]: released,
          });
          return undefined;
        } catch (error) {
          if (!isApiError(error) || !UNSEEN.has(error.status)) throw error;
          settled(errors, `versions of ${projectKey}`)[1](error);
          return { unseen: true };
        }
      },
    );
    return fetched;
  };
  const refreshVersions = async (projectKey: string) => {
    if (!online()) return;
    await readVersions(projectKey).then(
      ...settled(errors, `versions of ${projectKey}`),
    );
  };

  return {
    sprints,
    versions,
    defaultAssignee,
    /** Looks a project's versions up again (`jira.versions`, `jira.releasedVersions`). */
    readVersions,
    /** The site's priorities, as last looked up (kept for offline). */
    priorities: (): PriorityRef[] => settings.get('jira.priorities') ?? [],
    /** The site's issue link types, as last looked up (kept for offline). */
    linkTypes: (): IssueLinkType[] => settings.get('jira.linkTypes') ?? [],

    /**
     * The priority menu's choices: kept, else read now (none were read at
     * connect, or that failed).
     */
    priorityChoices: async () => {
      const kept = settings.get('jira.priorities') ?? [];
      const jira = client();
      if (kept.length > 0 || !jira || !online()) return kept;
      await readPriorities(jira);
      return settings.get('jira.priorities') ?? kept;
    },

    /**
     * The New issue form's choices. Issue types come from Jira when it's
     * reachable (kept per project for offline), else the kept ones, else
     * those seen on stored issues.
     */
    createOptions: async (asked?: string) => {
      const projects = issues.projectKeys();
      const projectKey = asked ?? projects[0] ?? null;
      if (!projectKey)
        return {
          projects,
          projectKey,
          types: [],
          epics: [],
          defaultAssignee: null,
          versions: [],
        };
      const kept = () => settings.get('jira.issueTypes')?.[projectKey];
      const jira = client();
      if (jira && online()) {
        await cache
          .read(
            `types:${projectKey}`,
            { window: DAY, valid: () => kept() !== undefined },
            async () => {
              const fetched = await fetchIssueTypes(jira, projectKey);
              stillIn(client, jira);
              settings.set('jira.issueTypes', {
                ...settings.get('jira.issueTypes'),
                [projectKey]: fetched,
              });
            },
          )
          .then(...settled(errors, `issue types of ${projectKey}`));
        // Who Jira gives it to when none is named, read with its types.
        await cache
          .read(
            `defaultAssignee:${projectKey}`,
            {
              window: DAY,
              valid: () =>
                settings.get('jira.defaultAssignees')?.[projectKey] !==
                undefined,
            },
            async () => {
              const assignee = await fetchDefaultAssignee(jira, projectKey);
              stillIn(client, jira);
              settings.set('jira.defaultAssignees', {
                ...settings.get('jira.defaultAssignees'),
                [projectKey]: assignee,
              });
            },
          )
          .then(...settled(errors, `default assignee of ${projectKey}`));
        // The Release picker's versions: read when none are kept.
        if (!settings.get('jira.versions')?.[projectKey])
          await refreshVersions(projectKey);
      }
      let types: { id: string; name: string }[] =
        kept()?.filter((type) => !type.subtask) ?? [];
      if (types.length === 0) types = issues.typesOf(projectKey);
      return {
        projects: projects.includes(projectKey)
          ? projects
          : [projectKey, ...projects],
        projectKey,
        types: types.map(({ id, name }) => ({ id, name })),
        epics: issues.epicsOf(projectKey),
        defaultAssignee: defaultAssignee(projectKey),
        // The unreleased ones: what a new issue is planned for.
        versions: (settings.get('jira.versions')?.[projectKey] ?? []).map(
          (v) => ({ id: v.versionId, name: v.name }),
        ),
      };
    },

    /**
     * Looked up from Jira when there are none kept yet; else the kept ones
     * answer at once and, once an hour old, the lookup refreshes them for
     * next time.
     */
    sprintChoices: async (key: string) => {
      const issue = issues.byKeys([key]).get(key);
      if (!issue) return { sprints: [] };
      const project = issue.projectKey;
      if (!settings.get('jira.sprints')?.[project])
        await refreshSprints(project);
      else void refreshSprints(project);
      return {
        sprints: sprints(issue.projectKey).flatMap((sprint) =>
          sprint.sprintId === null
            ? []
            : [
                {
                  id: sprint.sprintId,
                  name: sprint.name,
                  active: sprint.state === 'active',
                },
              ],
        ),
      };
    },

    /** Like the sprints: looked up when none are kept, else refreshed behind once an hour old. */
    versionChoices: async (key: string) => {
      const issue = issues.byKeys([key]).get(key);
      if (!issue) return { versions: [] };
      const project = issue.projectKey;
      if (!settings.get('jira.versions')?.[project])
        await refreshVersions(project);
      else void refreshVersions(project);
      const open = new Set(
        (settings.get('jira.versions')?.[issue.projectKey] ?? []).map(
          (v) => v.versionId,
        ),
      );
      return {
        versions: versions(issue.projectKey).map((v) => ({
          id: v.versionId,
          name: v.name,
          unreleased: open.has(v.versionId),
        })),
      };
    },
  };
}
