import type { CommandResult } from '../../shared/commands';
import { runRead } from './runRead';

// What a window asks of Jira on demand, outside the query registry
// (docs/data-layer.md › Looking up issues in Jira): main runs each, online
// only, and stores what it finds, so every view then reads it as stored.
// Called from hooks as the user types or picks (a menu, ⌘K, the Search
// page), never on render, so they read once rather than being cached.

/**
 * People to name (`people.search`): those the app holds first, then
 * Jira's user search; none when nothing came back.
 */
export async function searchPeople(
  query: string,
  limit?: number,
): Promise<NonNullable<CommandResult<'people.search'>>> {
  return (
    (await runRead('people.search', {
      query,
      ...(limit !== undefined ? { limit } : {}),
    })) ?? []
  );
}

/**
 * An issue by key from Jira (`issues.lookup`), stored and kept with the
 * looked-up ones; `again` after it failed or found nothing.
 */
export function lookupIssue(key: string, again?: boolean) {
  return runRead('issues.lookup', {
    key,
    ...(again !== undefined ? { again } : {}),
  });
}

/**
 * Jira's text search for the Search page (`search.jira`): the keys found,
 * in Jira's order, stored in the `searched` list. Throws what failed.
 */
export function searchJira(query: string, again?: boolean) {
  return runRead('search.jira', {
    query,
    ...(again !== undefined ? { again } : {}),
  });
}

/** Jira's free-text search as the user types (`search.jira { typing }`, ⌘P and link pickers). */
export async function searchJiraText(text: string, limit?: number) {
  const found = await runRead('search.jira', {
    query: text,
    typing: true,
    ...(limit !== undefined ? { limit } : {}),
  });
  return found?.issues ?? [];
}
