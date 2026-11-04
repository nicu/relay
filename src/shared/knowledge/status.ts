import type { Passage, PassageStatus, ReleaseIndex } from './types';

/** Resolutions that mean the work will not happen (lower case). */
const REJECTED = new Set([
  "won't do",
  'wont do',
  "won't fix",
  'wont fix',
  'duplicate',
  'cancelled',
  'canceled',
  'declined',
  'rejected',
  'obsolete',
]);

/**
 * What a passage says about the product, from where it lives (plan §4.2):
 * a spec of work Done in a released version is shipped; Done but not yet
 * released (or merged, not yet in a release) is pending; not Done is
 * planned; resolved as Won't Do or a duplicate is rejected; a comment is
 * discussion; code comments describe what runs.
 */
export function passageStatus(
  passage: Pick<Passage, 'kind' | 'context'>,
  releases: ReleaseIndex,
): PassageStatus {
  if (passage.kind === 'comment') return 'discussed';
  // Docs and code comments are read at HEAD: they describe what runs.
  if (passage.kind === 'code-comment' || passage.kind === 'doc') return 'does';
  const { issue, commit } = passage.context;
  if (issue) {
    if (issue.resolution && REJECTED.has(issue.resolution.toLowerCase())) {
      return 'rejected';
    }
    if (issue.category !== 'done') return 'planned';
    const versions = issue.fixVersions
      .map((name) => releases.version(issue.project, name))
      .filter((release) => release !== undefined);
    // Done with no version: shipped when the work was done, as far as
    // anything says. Done in versions: shipped once one of them is out.
    if (issue.fixVersions.length === 0) return 'shipped';
    return versions.some((release) => release.released) ? 'shipped' : 'pending';
  }
  if (commit) {
    if (!commit.mainline) return 'planned';
    const release = releases.ofCommit(commit.repo, commit.sha);
    if (release) return release.released ? 'shipped' : 'pending';
    // Merged, in no release yet: pending where the repository releases,
    // shipped where it ships on merge.
    return releases.releases(commit.repo) ? 'pending' : 'shipped';
  }
  return 'discussed';
}
