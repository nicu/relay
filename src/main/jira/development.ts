// Jira's Development panel (branches, pull requests, commits, builds) through
// the dev-status API the Jira web app itself uses. It is undocumented, so
// every field is read defensively and anything missing is left out.

import type { IssueDevelopment } from '../../shared/data/models';
import type { JiraClient } from './client';

type Dto = Record<string, unknown>;

const isObject = (value: unknown): value is Dto =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const objects = (value: unknown): Dto[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const text = (value: unknown) =>
  typeof value === 'string' && value ? value : undefined;
const count = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;
const time = (value: unknown) => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? undefined : at;
};

/** The summary's sections whose instance types have details worth reading. */
const DETAIL_SECTIONS = ['pullrequest', 'repository', 'branch'];

/**
 * One issue's development information, or null when Jira reports none (no
 * linked branches, commits or pull requests, or no dev tool integration).
 * `GET /issue/summary` first; only when it reports anything, the details
 * (`repository` and `pullrequest`) per instance type, in parallel. Builds
 * come from the summary's counts.
 */
export async function fetchIssueDevelopment(
  client: JiraClient,
  issueId: string,
  now = Date.now(),
): Promise<IssueDevelopment | null> {
  const response = await client.sendRequest<unknown>({
    url: '/rest/dev-status/latest/issue/summary',
    searchParams: { issueId },
  });
  const summary = isObject(response) ? response.summary : undefined;
  if (!isObject(summary)) return null;

  const instanceTypes = new Set<string>();
  for (const section of DETAIL_SECTIONS) {
    const part = summary[section];
    if (!isObject(part) || !isObject(part.byInstanceType)) continue;
    const overall = isObject(part.overall) ? count(part.overall.count) : 0;
    for (const [type, value] of Object.entries(part.byInstanceType)) {
      // An instance without its own count counts when the section does.
      const own =
        isObject(value) && 'count' in value ? count(value.count) : overall;
      if (own > 0) instanceTypes.add(type);
    }
  }
  const build = isObject(summary.build) ? summary.build.overall : undefined;
  const builds = isObject(build)
    ? {
        passed: count(build.successfulBuildCount),
        failed: count(build.failedBuildCount),
        total: count(build.count),
      }
    : undefined;
  if (instanceTypes.size === 0 && !builds?.total) return null;

  const details = await Promise.all(
    [...instanceTypes].flatMap((applicationType) =>
      ['repository', 'pullrequest'].map((dataType) =>
        client.sendRequest<unknown>({
          url: '/rest/dev-status/latest/issue/detail',
          searchParams: { issueId, applicationType, dataType },
        }),
      ),
    ),
  );
  const entries = details.flatMap((detail) =>
    isObject(detail) ? objects(detail.detail) : [],
  );
  return {
    ...toDevelopment(entries, now),
    ...(builds?.total ? { builds } : {}),
  };
}

/** The `detail` entries of every detail response → the panel, without builds. */
export function toDevelopment(entries: Dto[], now: number): IssueDevelopment {
  const branches = new Map<string, IssueDevelopment['branches'][number]>();
  const pullRequests = new Map<
    string,
    IssueDevelopment['pullRequests'][number]
  >();
  const commits = new Map<string, { id: string; url?: string; at?: number }>();

  for (const entry of entries) {
    for (const branch of objects(entry.branches)) {
      const name = text(branch.name);
      if (!name) continue;
      const repository = isObject(branch.repository)
        ? branch.repository
        : undefined;
      const repo = text(repository?.name) ?? text(branch.repositoryName);
      branches.set(`${repo ?? ''}\n${name}`, {
        name,
        url: text(branch.url),
        repo,
      });
    }
    for (const pr of objects(entry.pullRequests)) {
      const id = text(pr.id) ?? text(pr.url);
      if (!id) continue;
      const repo = text(pr.repositoryName) ?? text(pr.repositoryUrl) ?? '';
      pullRequests.set(`${repo}\n${id}`, {
        id,
        title: text(pr.name) ?? text(pr.title) ?? id,
        url: text(pr.url),
        status: prStatus(pr),
        review: reviewOf(pr.reviewers),
        updatedAt: time(pr.lastUpdate) ?? time(pr.updatedDate),
      });
    }
    for (const repository of objects(entry.repositories)) {
      for (const commit of objects(repository.commits)) {
        const sha = text(commit.id);
        if (!sha) continue;
        commits.set(sha, {
          id: text(commit.displayId) ?? sha.slice(0, 7),
          url: text(commit.url),
          at: time(commit.authorTimestamp),
        });
      }
    }
  }

  const latest = [...commits.values()].reduce<
    { id: string; url?: string; at?: number } | undefined
  >(
    (best, commit) =>
      !best || (commit.at ?? 0) > (best.at ?? 0) ? commit : best,
    undefined,
  );
  return {
    branches: [...branches.values()],
    pullRequests: [...pullRequests.values()].sort(
      (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
    ),
    commits: { count: commits.size, ...(latest ? { latest } : {}) },
    syncedAt: now,
  };
}

function prStatus(pr: Dto): IssueDevelopment['pullRequests'][number]['status'] {
  const status = String(pr.status ?? '').toUpperCase();
  if (status === 'MERGED') return 'merged';
  if (status === 'DECLINED' || status === 'CLOSED') return 'declined';
  if (status === 'DRAFT' || pr.draft === true || pr.isDraft === true)
    return 'draft';
  return 'open';
}

/**
 * Changes requested by anyone wins, then approved by anyone; reviewers who
 * haven't answered make it pending. No reviewers: unknown.
 */
function reviewOf(
  value: unknown,
): IssueDevelopment['pullRequests'][number]['review'] {
  const reviewers = objects(value);
  if (reviewers.length === 0) return undefined;
  const states = reviewers.map((reviewer) =>
    String(reviewer.status ?? reviewer.approvalStatus ?? '').toUpperCase(),
  );
  if (
    states.some((state) =>
      ['NEEDS_WORK', 'CHANGES_REQUESTED', 'REJECTED'].includes(state),
    )
  )
    return 'changes-requested';
  if (
    reviewers.some((reviewer) => reviewer.approved === true) ||
    states.includes('APPROVED')
  )
    return 'approved';
  return 'pending';
}
