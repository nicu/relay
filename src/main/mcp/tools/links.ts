// Link tools: a relation between two issues, by the site's own words, and a
// web link kept in Relay only. A relation with a draft on either side waits
// with the draft and runs at once for any caller.

import { z } from 'zod';
import { excerptMarkdown } from '../../../shared/excerpt';
import { sameName } from '../../../shared/issue-choices';
import { otherSide, relationChoices } from '../../../shared/issue-relations';
import { isDraftIssueKey } from '../../../shared/new-issue';
import { ISSUE_MUTATIONS } from '../../../shared/features/issues/operations';
import { ISSUE_QUERIES } from '../../../shared/features/issues/reads';
import type { McpToolDef } from '../types';
import { details, write } from './issue-helpers';
import {
  fail,
  fieldsOf,
  issueKey,
  notStored,
  ok,
  read,
  tool,
  type McpToolDeps,
} from './shared';
import { runQuery } from '../../data/queries';

export function linkTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'get_mentions',
      effect: 'read',
      description:
        "An issue's backlinks: every stored place whose text names its key (other issues' descriptions, comments and rich-text fields, newest issue first). Each has its issue, what the place is (`source`, `label`), an excerpt with the key in **bold**, and `linked`: whether that issue already has a Jira link to this one (or is its parent, epic or subtask). Link one that isn't with link_issues. Only stored text counts: issues opened in the app or fetched with Fetch Everything.",
      input: fieldsOf(ISSUE_QUERIES.issueMentions, { key: issueKey }),
      run: async ({ key }) => {
        const upper = key.trim().toUpperCase();
        if (!runQuery(deps.queries, 'issueFields', { key: upper }).data)
          return fail(notStored(upper));
        const { data } = await read(deps, 'issueMentions', { key: upper });
        return ok({
          key: upper,
          mentions: data.map(({ key: _key, issue, excerpt, ...mention }) => ({
            ...(issue && {
              issue: {
                key: issue.key,
                summary: issue.summary,
                status: issue.status.name,
                type: issue.type,
              },
            }),
            ...mention,
            excerpt: excerptMarkdown(excerpt),
          })),
        });
      },
    }),
    tool({
      name: 'link_issues',
      calls: ['issueRelationAdd'],
      // Any caller when a draft is on either side; else write mode (in `write`).
      description:
        'Links two issues: `relation` is how `key` relates to `other`, one of the site\'s ("Blocked by", "Blocks", "Relates to", "Duplicates"…; get_issue\'s `related` lists an issue\'s links). Shows in the app (both issues\' Related) at once and syncs to Jira in the background. May wait for approval; with a draft on either side (D-1, D-2…) it waits with the draft and is linked once both are in Jira.',
      input: {
        ...fieldsOf(ISSUE_MUTATIONS.issueRelationAdd, { key: issueKey }),
        other: issueKey.describe('The other issue, e.g. ONE-14.'),
        relation: z
          .string()
          .min(1)
          .describe('How `key` relates to `other`: "Blocked by", "Blocks"…'),
      },
      run: ({ key, other, relation }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const otherKey = details(deps, other).issue.key;
        const choices = relationChoices(issue.linkTypes);
        const choice = choices.find((one) => sameName(one.label, relation));
        if (!choice) {
          return fail(
            `No relation “${relation}” on this site. The relations: ${choices.map((one) => one.label).join(', ')}.`,
          );
        }
        // Kept with the draft when the other side is one.
        const draftSide = !isDraftIssueKey(upper) && isDraftIssueKey(otherKey);
        const params = draftSide
          ? {
              key: otherKey,
              otherKey: upper,
              type: choice.type.name,
              side: otherSide(choice.side),
            }
          : { key: upper, otherKey, type: choice.type.name, side: choice.side };
        return write(
          deps,
          caller,
          {
            tool: 'link_issues',
            args: { key: upper, other: otherKey, relation },
            call: { mutation: 'issueRelationAdd', params },
            summary: `Link ${upper}: ${choice.label} ${otherKey}`,
          },
          () => ({ key: upper, related: details(deps, upper).related }),
        );
      },
    }),

    tool({
      name: 'unlink_issues',
      calls: ['issueRelationRemove'],
      description:
        "Removes an issue link: `id` is the link's `linkId` in get_issue's `related` (the parent and subtasks aren't links). Gone from both issues in the app at once; removed in Jira in the background. May wait for approval; on a draft it runs at once.",
      input: fieldsOf(ISSUE_MUTATIONS.issueRelationRemove, {
        key: issueKey,
        id: z
          .string()
          .min(1)
          .describe("The link's id: `linkId` in get_issue's `related`."),
      }),
      run: ({ key, id }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const link = issue.related.find((item) => item.linkId === id);
        if (!link)
          return fail(`${upper} has no link ${id}. get_issue lists its links.`);
        return write(
          deps,
          caller,
          {
            tool: 'unlink_issues',
            args: { key: upper, id },
            call: {
              mutation: 'issueRelationRemove',
              params: { key: upper, otherKey: link.key, id },
            },
            summary: `Remove link from ${upper}: ${link.relation} ${link.key}`,
          },
          () => ({ key: upper, related: details(deps, upper).related }),
        );
      },
    }),

    tool({
      name: 'add_web_link',
      calls: ['issueLinkAdd'],
      description:
        "Adds a web link to an issue's Links, in Relay only: it doesn't reach Jira. May wait for approval.",
      input: fieldsOf(ISSUE_MUTATIONS.issueLinkAdd, {
        key: issueKey,
        url: z.string().url().describe('The address (http or https).'),
        title: 'What to call it.',
      }),
      run: ({ key, url, title }, caller) => {
        const { key: upper } = details(deps, key).issue;
        if (!/^https?:/i.test(url))
          throw new Error('Only http and https links.');
        return write(
          deps,
          caller,
          {
            tool: 'add_web_link',
            args: { key: upper, url, title },
            call: {
              mutation: 'issueLinkAdd',
              params: { key: upper, url, title },
            },
            summary: `Add a link to ${upper}`,
          },
          () => ({ key: upper, links: details(deps, upper).links }),
        );
      },
    }),

    tool({
      name: 'remove_web_link',
      calls: ['issueLinkRemove'],
      description:
        "Removes a web link added in Relay, by its `id` in get_issue's `links` (`local:…`). Links from Jira stay. May wait for approval.",
      input: fieldsOf(ISSUE_MUTATIONS.issueLinkRemove, {
        key: issueKey,
        id: z.string().min(1).describe('The link id.'),
      }),
      run: ({ key, id }, caller) => {
        const { key: upper } = details(deps, key).issue;
        if (!id.startsWith('local:')) {
          throw new Error(
            'Only links added in Relay (`local:…`) can be removed.',
          );
        }
        return write(
          deps,
          caller,
          {
            tool: 'remove_web_link',
            args: { key: upper, id },
            call: { mutation: 'issueLinkRemove', params: { key: upper, id } },
            summary: `Remove a link from ${upper}`,
          },
          () => ({ key: upper, links: details(deps, upper).links }),
        );
      },
    }),
  ];
}
