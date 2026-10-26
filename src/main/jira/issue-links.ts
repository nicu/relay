// Issue links between two issues (Blocks, Relates…), for the outbox
// (sync/outbox.ts) and the link menu's choices (docs/data-layer.md › Issue
// links).

import { isApiError } from 'jira.js';
import type { IssueLinkType, LinkSide } from '../../shared/data/models';
import { isSymmetric } from '../../shared/issue-relations';
import type { JiraClient } from './client';

/** A link as an issue's `issuelinks` lists it. */
interface LinkEntry {
  id?: string;
  type?: { name?: string };
  inwardIssue?: { key?: string };
  outwardIssue?: { key?: string };
}

/** A link to make: from `key`, on `side`, to `otherKey`. */
export interface LinkRequest {
  key: string;
  otherKey: string;
  type: IssueLinkType;
  side: LinkSide;
}

/** The site's link types, in Jira's order. */
export async function fetchLinkTypes(
  client: JiraClient,
): Promise<IssueLinkType[]> {
  const answer = await client.issueLinkTypes.getIssueLinkTypes();
  return (answer.issueLinkTypes ?? []).flatMap((type) =>
    type.name
      ? [
          {
            name: type.name,
            inward: type.inward ?? type.name,
            outward: type.outward ?? type.name,
          },
        ]
      : [],
  );
}

async function linksOf(client: JiraClient, key: string): Promise<LinkEntry[]> {
  const issue = await client.issues.getIssue({
    issueIdOrKey: key,
    fields: ['issuelinks'],
  });
  const links = (issue.fields as { issuelinks?: unknown } | undefined)
    ?.issuelinks;
  return Array.isArray(links) ? (links as LinkEntry[]) : [];
}

/** A link of the request's type with the other issue, on either side. */
const joins = (entry: LinkEntry, link: LinkRequest) =>
  entry.type?.name === link.type.name &&
  (entry.inwardIssue?.key === link.otherKey ||
    entry.outwardIssue?.key === link.otherKey);

/** The link asked for: the other issue on the side asked (either, when both read the same). */
const wanted = (entry: LinkEntry, link: LinkRequest) =>
  joins(entry, link) &&
  (isSymmetric(link.type) ||
    (link.side === 'inward' ? entry.inwardIssue : entry.outwardIssue)?.key ===
      link.otherKey);

/** The link's id in Jira, when it's there. */
export async function findIssueLink(
  client: JiraClient,
  link: LinkRequest,
): Promise<string | null> {
  return (
    (await linksOf(client, link.key)).find((e) => wanted(e, link))?.id ?? null
  );
}

/**
 * Whether Jira's create takes the issues the other way round from how an
 * issue's `issuelinks` lists them: learned from the first link made, kept
 * for the run.
 */
let reversed = false;

/**
 * Makes the link (one already there counts) and returns its id. Jira's
 * create answers nothing and names its sides differently from its reads, so
 * the issue's links are read after: a link made the wrong way round is
 * removed and made again the other way, and that way is kept for the run.
 */
export async function createIssueLink(
  client: JiraClient,
  link: LinkRequest,
): Promise<string> {
  const before = await linksOf(client, link.key);
  const there = before.find((entry) => wanted(entry, link));
  if (there?.id) return there.id;
  const known = new Set(before.map((entry) => entry.id));
  const make = async (swap: boolean) => {
    const [inward, outward] =
      (link.side === 'inward') !== swap
        ? [link.otherKey, link.key]
        : [link.key, link.otherKey];
    await client.issueLinks.linkIssues({
      type: { name: link.type.name },
      inwardIssue: { key: inward },
      outwardIssue: { key: outward },
    });
    return (await linksOf(client, link.key)).filter(
      (entry) => !known.has(entry.id) && joins(entry, link),
    );
  };
  const made = await make(reversed);
  const right = made.find((entry) => wanted(entry, link));
  if (right?.id) return right.id;
  // The wrong way round: undone, then made the other way.
  for (const wrong of made)
    if (wrong.id) await deleteIssueLink(client, wrong.id);
  reversed = !reversed;
  const again = (await make(reversed)).find((entry) => wanted(entry, link));
  if (!again?.id) throw new Error('Jira didn’t make the link as asked.');
  return again.id;
}

/** Removes a link; one already gone counts. */
export async function deleteIssueLink(
  client: JiraClient,
  id: string,
): Promise<void> {
  try {
    await client.issueLinks.deleteIssueLink({ linkId: id });
  } catch (error) {
    if (!(isApiError(error) && error.status === 404)) throw error;
  }
}
