// Files on an issue. There is no tool to attach: it would let a client send
// any local file to Jira.

import { z } from 'zod';
import type { McpToolDef } from '../types';
import { details, write } from './issue-helpers';
import { ISSUE_MUTATIONS } from '../../../shared/features/issues/operations';
import {
  fieldsOf,
  issueKey,
  JIRA_SYNC,
  tool,
  type McpToolDeps,
} from './shared';

export function attachmentTools(deps: McpToolDeps): McpToolDef[] {
  return [
    tool({
      name: 'remove_attachment',
      calls: ['issueAttachmentRemove'],
      description: `Removes a file from an issue, by its \`id\` in get_issue's attachments. May wait for approval. ${JIRA_SYNC}`,
      input: fieldsOf(ISSUE_MUTATIONS.issueAttachmentRemove, {
        key: issueKey,
        id: z.string().min(1).describe('The file id.'),
      }),
      run: ({ key, id }, caller) => {
        const issue = details(deps, key);
        const { key: upper } = issue.issue;
        const file = issue.attachments.find((item) => item.id === id);
        if (!file) throw new Error(`${upper} has no file ${id}.`);
        return write(
          deps,
          caller,
          {
            tool: 'remove_attachment',
            args: { key: upper, id },
            call: {
              mutation: 'issueAttachmentRemove',
              params: { key: upper, id },
            },
            summary: `Remove ${file.filename} from ${upper}`,
          },
          () => ({ key: upper, attachments: details(deps, upper).attachments }),
        );
      },
    }),
  ];
}
