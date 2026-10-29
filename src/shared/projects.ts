// Jira projects: the ones the user can browse, and the ones they follow
// (docs/plans/projects.md).

/** A project the user can browse: its key and name. */
export interface ProjectRef {
  key: string;
  name: string;
}
