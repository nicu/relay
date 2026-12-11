// The git watcher (docs/plans/git-status.md, docs/plans/playbooks.md ›
// Triggers): each linked repository's branches, read again when git changes
// them (its refs, HEAD, a fetch; worktrees share them) and every two minutes
// besides. A new branch naming an issue, or one merged since, offers to run
// the playbook Settings › Repositories picks for it: a toast and a
// notification, asking first. The first read of a repository is a baseline:
// branches already there offer nothing. Relay reads repositories, never
// writes them. Also: Copy Branch Name.

import { watch, type FSWatcher } from 'node:fs';
import path from 'node:path';
import { branchName } from '../../shared/branch-name';
import {
  branchKeys,
  diffBranches,
  isBaseBranch,
  type BranchEvent,
  type BranchSnapshot,
} from '../../shared/git-branches';
import { issueKeysIn } from '../../shared/issue-key';
import type { Repository } from '../../shared/assistant';
import { git } from '../assistant/tools/run';
import type { AppContext } from '../core/context';

/** A repository's branches as git has them now; null when it can't be read. */
export async function readBranches(
  repo: Repository,
): Promise<BranchSnapshot[] | null> {
  const refs = await git(repo.path, [
    'for-each-ref',
    '--format=%(refname:short)%1f%(objectname)%1f%(upstream:track)%1f%(contents:subject)',
    'refs/heads',
  ]);
  if (!refs.ok) return null;
  const branches = refs.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [name, sha, track, subject] = line.split('\x1f');
      return {
        name,
        sha,
        gone: (track ?? '').includes('gone'),
        // Its own work names its issue (a branch just cut from main doesn't).
        worked: branchKeys(name).some((key) =>
          issueKeysIn((subject ?? '').toUpperCase()).includes(key),
        ),
      };
    });
  const base = branches.find((one) => isBaseBranch(one.name))?.name;
  // Merged: its upstream deleted (the remote's merge), or its tip, a commit
  // naming its issue, on the default branch with a commit there naming it
  // too (a branch just cut from the tip holds no work, so it isn't).
  let merged = new Set<string>();
  let named = new Set<string>();
  if (base) {
    const [list, log] = await Promise.all([
      git(repo.path, ['branch', '--merged', base, '--format=%(refname:short)']),
      git(repo.path, ['log', base, '-300', '--format=%s%n%b']),
    ]);
    if (list.ok) merged = new Set(list.stdout.split('\n').filter(Boolean));
    if (log.ok) named = new Set(issueKeysIn(log.stdout.toUpperCase()));
  }
  return branches.map((branch) => ({
    repo: repo.id,
    name: branch.name,
    sha: branch.sha,
    merged:
      branch.gone ||
      (merged.has(branch.name) &&
        branch.worked &&
        !isBaseBranch(branch.name) &&
        branchKeys(branch.name).some((key) => named.has(key))),
  }));
}

export function registerGitWatch(
  context: AppContext,
  deps: {
    /** A stored issue's summary and type; null: not this site's, or not stored. */
    issue: (key: string) => { summary: string; type?: string } | null;
    /** Reads a repository's branches (tests give their own). */
    read?: (repo: Repository) => Promise<BranchSnapshot[] | null>;
    /** Watches a folder for changes (tests: none). */
    watchFolder?: (folder: string, onChange: () => void) => (() => void) | null;
  },
) {
  const { commands, stores, settings } = context;
  const read = deps.read ?? readBranches;

  commands.handle('issues.copyBranchName', ({ key }, origin) => {
    const issueKey = key.trim().toUpperCase();
    const issue = deps.issue(issueKey);
    const name = branchName(stores.get('app.preferences').branchName, {
      key: issueKey,
      summary: issue?.summary ?? '',
      type: issue?.type,
    });
    void commands.run('app.copyText', { text: name }, origin.window);
    void commands.run(
      'app.toast',
      { message: `Copied ${name}.` },
      origin.window,
    );
    return { name };
  });

  /** Offers the playbook picked for what happened, on its issue: asking first. */
  const offer = (event: BranchEvent) => {
    const prefs = stores.get('app.preferences');
    const id =
      event.type === 'branch' ? prefs.branchPlaybook : prefs.mergePlaybook;
    const playbook = stores.get('playbooks').find((one) => one.id === id);
    if (!playbook || !deps.issue(event.key)) return;
    const what =
      event.type === 'branch'
        ? `${event.key} has a new branch, ${event.branch}`
        : `${event.key}'s branch ${event.branch} is merged`;
    // It asks for something: its dialog, waiting until answered, and the
    // notification while Relay isn't in front. A click opens the run dialog; Run runs
    // it as it stands (`playbooks.runOffered`), the dialog only when there's
    // a status to pick.
    const params = { id: playbook.id, key: event.key };
    const open = { id: 'playbooks.open' as const, params };
    const run = { id: 'playbooks.runOffered' as const, params };
    void commands.run(
      'notify.post',
      {
        key: `git:${event.type}:${event.key}:${event.branch}`,
        title: `${playbook.name} on ${event.key}?`,
        body: `${what}.`,
        message: `${what}. Run “${playbook.name}”?`,
        issueKey: event.key,
        open,
        actions: [{ label: `Run ${playbook.name}`, call: run }],
        when: 'always',
        sticky: true,
        attention: 'once',
      },
      null,
    );
  };

  /** Reads a repository again: what changed since the last read, offered. */
  const scan = async (repo: Repository) => {
    const after = await read(repo);
    if (!after) return;
    const kept = settings.get('git.branches') ?? {};
    const before = kept[repo.id] ?? null;
    settings.set('git.branches', { ...kept, [repo.id]: after });
    for (const event of diffBranches(before, after)) offer(event);
  };

  // Each linked repository watched where git keeps its refs (worktrees too).
  let closers: (() => void)[] = [];
  let pending = new Map<string, ReturnType<typeof setTimeout>>();
  const soon = (repo: Repository) => {
    clearTimeout(pending.get(repo.id));
    pending.set(
      repo.id,
      setTimeout(() => void scan(repo).catch(() => undefined), 1000),
    );
  };
  /** The latest `watchAll`: an earlier one still awaiting git gives way. */
  let generation = 0;
  const watchAll = async () => {
    const run = ++generation;
    for (const close of closers) close();
    closers = [];
    const repos = stores.get('app.preferences').repositories;
    for (const repo of repos) {
      void scan(repo).catch(() => undefined);
      const common = await git(repo.path, ['rev-parse', '--git-common-dir']);
      // The account closed while git answered: nothing is left to close it.
      if (context.scope.closed) return;
      // The repositories changed meanwhile: the newer run watches them.
      if (run !== generation) return;
      if (!common.ok) continue;
      const dir = path.resolve(repo.path, common.stdout.trim());
      const watchFolder = deps.watchFolder ?? watchRefs;
      const close = watchFolder(dir, () => soon(repo));
      if (close) closers.push(close);
    }
  };
  void watchAll();
  let linked = JSON.stringify(stores.get('app.preferences').repositories);
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const now = JSON.stringify(stores.get('app.preferences').repositories);
    if (now === linked) return;
    linked = now;
    void watchAll();
  });
  context.scope.interval(() => {
    for (const repo of stores.get('app.preferences').repositories)
      void scan(repo).catch(() => undefined);
  }, 120_000);
  context.scope.add(() => {
    for (const close of closers) close();
    for (const timer of pending.values()) clearTimeout(timer);
    pending = new Map();
  });

  /** Every linked repository read now (⌘K's Check Repositories Now). */
  const rescan = async () => {
    for (const repo of stores.get('app.preferences').repositories)
      await scan(repo).catch(() => undefined);
  };
  commands.handle('git.rescan', () => rescan());
  return { rescan };
}

/**
 * Watches a repository's git folder where branches change: its refs (a new
 * branch, a commit, a fetch), HEAD (a checkout), packed refs and FETCH_HEAD.
 */
function watchRefs(dir: string, onChange: () => void): (() => void) | null {
  const watchers: FSWatcher[] = [];
  const add = (target: string, recursive: boolean) => {
    try {
      const watcher = watch(target, { recursive }, onChange);
      // The system refusing to watch (too many open files): the two-minute
      // read covers it, as for a folder that isn't there.
      watcher.on('error', () => watcher.close());
      watchers.push(watcher);
    } catch {
      // Not there (no packed refs yet): the two-minute read covers it.
    }
  };
  add(dir, false);
  add(path.join(dir, 'refs'), true);
  return () => {
    for (const watcher of watchers) watcher.close();
  };
}
