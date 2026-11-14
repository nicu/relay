// Who a commit's author is in Jira. Git knows an author by an email and a
// name; Jira knows people by account id, a display name and, where the site
// shares it, an email. Only an exact match counts: the same email (any
// case), else the same display name (any case, spaces collapsed) when one
// person has it. Nothing is guessed from a part of a name or an address.
// Shared by Triage's Assignee suggestion and Inbox's Who else knows this
// code.

import type { Person } from './data/models';

/** A commit's author as git records it. */
export interface CodeAuthor {
  name?: string | null;
  email?: string | null;
}

/** Someone Jira knows, with their email when the site shares it. */
export type JiraPerson = Person & { email?: string };

const emailKey = (email: string | null | undefined) =>
  email?.trim().toLowerCase() || null;

const nameKey = (name: string | null | undefined) =>
  name?.trim().replace(/\s+/g, ' ').toLowerCase() || null;

/**
 * A matcher over `people`: the one person an author is, or null. A display
 * name two people share matches neither.
 */
export function authorMatcher<P extends JiraPerson>(people: readonly P[]) {
  const byEmail = new Map<string, P>();
  const byName = new Map<string, P | null>();
  for (const person of people) {
    const email = emailKey(person.email);
    if (email) byEmail.set(email, person);
    const name = nameKey(person.name);
    if (!name) continue;
    const seen = byName.get(name);
    // The same name on two accounts: it says nothing about who.
    byName.set(
      name,
      seen === undefined || seen?.id === person.id ? person : null,
    );
  }
  return (author: CodeAuthor): P | null => {
    const email = emailKey(author.email);
    if (email) {
      const found = byEmail.get(email);
      if (found) return found;
    }
    const name = nameKey(author.name);
    return (name && byName.get(name)) || null;
  };
}

/** Commits by an author, as product knowledge counts them over some files. */
export interface AuthorCommits extends CodeAuthor {
  commits: number;
  /** The file they changed most of those, `repo|path`'s path. */
  topFile?: string;
  /** Their commits to it. */
  topFileCommits?: number;
  /** Their newest commit there, epoch ms. */
  lastAt?: number;
}

/** A Jira person and the commits that make them so. */
export interface PersonCommits<P extends JiraPerson = JiraPerson> {
  person: P;
  commits: number;
  topFile?: string;
  topFileCommits?: number;
  lastAt?: number;
}

/**
 * The authors who are Jira people, their commits added up where one person
 * committed under two identities, most commits first. Authors who match
 * nobody are left out.
 */
export function matchAuthors<P extends JiraPerson>(
  authors: readonly AuthorCommits[],
  people: readonly P[],
): PersonCommits<P>[] {
  const match = authorMatcher(people);
  const found = new Map<string, PersonCommits<P>>();
  for (const author of authors) {
    const person = match(author);
    if (!person) continue;
    const one = found.get(person.id);
    if (!one) {
      found.set(person.id, {
        person,
        commits: author.commits,
        ...(author.topFile ? { topFile: author.topFile } : {}),
        ...(author.topFileCommits !== undefined
          ? { topFileCommits: author.topFileCommits }
          : {}),
        ...(author.lastAt !== undefined ? { lastAt: author.lastAt } : {}),
      });
      continue;
    }
    one.commits += author.commits;
    if ((author.topFileCommits ?? 0) > (one.topFileCommits ?? 0)) {
      one.topFile = author.topFile;
      one.topFileCommits = author.topFileCommits;
    }
    if (author.lastAt !== undefined)
      one.lastAt = Math.max(one.lastAt ?? 0, author.lastAt);
  }
  return [...found.values()].sort(
    (a, b) =>
      b.commits - a.commits || a.person.name.localeCompare(b.person.name),
  );
}
