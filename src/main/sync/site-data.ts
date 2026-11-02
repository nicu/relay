import { topics, type Topic } from '../../shared/data/topics';
import { inKnownProject } from '../../shared/issue-key';
import type { RichTextField } from '../../shared/rich-fields';
import type { IssueLinkType } from '../../shared/data/models';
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
  fetchOpenVersions,
  fetchPriorities,
  type PriorityRef,
  type VersionRef,
} from '../jira/issue-edits';
import { fetchLinkTypes } from '../jira/issue-links';
import { fetchProjects } from '../jira/projects';
import { fetchOpenSprints, openSprints, type SprintRef } from '../jira/sprints';
import type { ClientSource, Stores } from './deps';

/** How long the project list is used before it's read again. */
const PROJECTS_FRESH_FOR = 7 * 24 * 60 * 60_000;

interface SiteDeps {
  client: ClientSource;
  online: () => boolean;
  settings: Settings;
  stores: Stores;
  issues: IssueRepository;
  /** Announces changed topics (sync.changed): the Settings modal's fields. */
  changed: (topics: Topic[]) => void;
}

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

/** The site's custom fields and projects, and what's found among them. */
function siteFields({ settings, stores, issues, client, changed }: SiteDeps) {
  // The site's custom fields: kept (`jira.fields`) so points, sprint and
  // start date work offline from the start, and read again once per run.
  // Settings shows their names (the testing instructions picker), so
  // it hears when they arrive, whichever sync looked them up.
  let fields: SiteField[] | undefined = settings.get('jira.fields');
  let fieldsRead = false;
  let loadingFields: Promise<void> | undefined;
  let loadingProjects: Promise<void> | undefined;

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
  });

  // The project keys are checked against: read at sign-in, then when a
  // week old or on Refresh Everything; a failure keeps the stored ones.
  stores.define('jira.projects', settings.get('jira.projects')?.keys ?? []);
  stores.define(
    'jira.projectList',
    settings.get('jira.projects')?.projects ?? null,
  );
  stores.define('jira.siteFields', shown());

  const loadProjects = (jira: JiraClient, { force = false } = {}) => {
    const kept = settings.get('jira.projects');
    if (
      !force &&
      kept?.projects &&
      Date.now() - kept.readAt < PROJECTS_FRESH_FOR
    )
      return Promise.resolve();
    loadingProjects ??= fetchProjects(jira)
      .then((projects) => {
        const keys = projects.map((project) => project.key);
        settings.set('jira.projects', { keys, readAt: Date.now(), projects });
        stores.set('jira.projects', keys);
        stores.set('jira.projectList', projects);
      })
      .catch((error: unknown) => {
        if (!isOfflineError(error))
          console.warn('[jira] projects not read', error);
      })
      .finally(() => {
        loadingProjects = undefined;
      });
    return loadingProjects;
  };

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

  const loadFields = (jira: JiraClient) => {
    if (fieldsRead) return Promise.resolve();
    loadingFields ??= Promise.all([
      fetchCustomFields(jira),
      // The priority menu's choices, kept for offline; a failure keeps the
      // stored ones.
      fetchPriorities(jira)
        .then((list) => settings.set('jira.priorities', list))
        .catch((error: unknown) => {
          if (!isOfflineError(error))
            console.warn('[jira] priorities not read', error);
        }),
      // The link menu's choices, likewise.
      fetchLinkTypes(jira)
        .then((list) => settings.set('jira.linkTypes', list))
        .catch((error: unknown) => {
          if (!isOfflineError(error))
            console.warn('[jira] link types not read', error);
        }),
      loadProjects(jira),
    ])
      .then(([read]) => {
        fields = read;
        fieldsRead = true;
        settings.set('jira.fields', read);
        stores.set('jira.siteFields', shown());
        changed([topics.settings()]);
      })
      .catch(() => undefined)
      .finally(() => {
        loadingFields = undefined;
      });
    return loadingFields;
  };

  return {
    loadFields,
    loadProjects,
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
      const raw = issues.withRaw(key)?.raw as
        | { fields?: Record<string, unknown> }
        | undefined;
      return (
        candidates.find((field) => raw?.fields && field in raw.fields) ??
        candidates[0] ??
        null
      );
    },
    /**
     * A key-shaped word (`UVX-0750749` in a member's id) is asked of Jira
     * only when its project exists, or the issue is stored; with no project
     * list yet, the pattern alone decides.
     */
    knownKey: (key: string) =>
      issues.byKeys([key]).has(key) ||
      inKnownProject(key, stores.get('jira.projects')),
  };
}

/** What the menus and the New issue form offer, kept for offline. */
function siteChoices(
  { settings, issues, client, online }: SiteDeps,
  { sprintField }: Pick<ReturnType<typeof siteFields>, 'sprintField'>,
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
    try {
      const fetched = await fetchOpenSprints(jira, projectKey, field);
      settings.set('jira.sprints', {
        ...settings.get('jira.sprints'),
        [projectKey]: fetched,
      });
    } catch (error) {
      if (!isOfflineError(error)) console.warn('[jira] sprints', error);
    }
  };

  // The fix versions menu's choices: a project's unreleased versions as
  // last looked up (kept for offline), then any its stored issues have.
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
  const refreshVersions = async (projectKey: string) => {
    const jira = client();
    if (!jira || !online()) return;
    try {
      const fetched = await fetchOpenVersions(jira, projectKey);
      settings.set('jira.versions', {
        ...settings.get('jira.versions'),
        [projectKey]: fetched,
      });
    } catch (error) {
      if (!isOfflineError(error)) console.warn('[jira] versions', error);
    }
  };

  return {
    sprints,
    versions,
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
      try {
        const list = await fetchPriorities(jira);
        settings.set('jira.priorities', list);
        return list;
      } catch (error) {
        if (!isOfflineError(error))
          console.warn('[jira] priorities not read', error);
        return kept;
      }
    },

    /**
     * The New issue form's choices. Issue types come from Jira when it's
     * reachable (kept per project for offline), else the kept ones, else
     * those seen on stored issues.
     */
    createOptions: async (asked?: string) => {
      const projects = issues.projectKeys();
      const projectKey = asked ?? projects[0] ?? null;
      if (!projectKey) return { projects, projectKey, types: [], epics: [] };
      const kept = settings.get('jira.issueTypes') ?? {};
      let types: { id: string; name: string }[] =
        kept[projectKey]?.filter((type) => !type.subtask) ?? [];
      const jira = client();
      if (jira && online()) {
        try {
          const fetched = await fetchIssueTypes(jira, projectKey);
          settings.set('jira.issueTypes', { ...kept, [projectKey]: fetched });
          types = fetched.filter((type) => !type.subtask);
        } catch (error) {
          if (!isOfflineError(error)) console.warn('[jira] issue types', error);
        }
      }
      if (types.length === 0) types = issues.typesOf(projectKey);
      return {
        projects: projects.includes(projectKey)
          ? projects
          : [projectKey, ...projects],
        projectKey,
        types: types.map(({ id, name }) => ({ id, name })),
        epics: issues.epicsOf(projectKey),
      };
    },

    /**
     * Looked up from Jira when there are none kept yet; else the kept ones
     * answer at once and the lookup refreshes them for next time.
     */
    sprintChoices: async (key: string) => {
      const issue = issues.byKeys([key]).get(key);
      if (!issue) return { sprints: [] };
      if (settings.get('jira.sprints')?.[issue.projectKey])
        void refreshSprints(issue.projectKey);
      else await refreshSprints(issue.projectKey);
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

    /** Like the sprints: looked up when none are kept, else refreshed behind. */
    versionChoices: async (key: string) => {
      const issue = issues.byKeys([key]).get(key);
      if (!issue) return { versions: [] };
      if (settings.get('jira.versions')?.[issue.projectKey])
        void refreshVersions(issue.projectKey);
      else await refreshVersions(issue.projectKey);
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
