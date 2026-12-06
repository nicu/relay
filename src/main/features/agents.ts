import {
  AGENT_SCHEMES,
  AGENT_TARGETS,
  agentCli,
  agentLabel,
  agentLink,
  promptCap,
} from '../../shared/agents';
import { ANY_PROJECT, type Repository } from '../../shared/assistant';
import type { ConversationScope } from '../../shared/conversations';
import type { Skill } from '../../shared/skills';
import { gatherRuleContext } from '../assistant/context';
import { scopeText } from '../assistant/prompts';
import type { AppContext } from '../core/context';
import type { Queries } from '../data/queries';
import { checkLink } from '../outbound/links';

/** A handoff's note quotes this much of what was asked. */
const ASK_MAX = 80;

/** What is asked when an issue is opened as it is, in Relay's chat. */
const ASK_AS_IT_IS = 'Where does this stand, and what’s left to do?';

/** Every prompt ends with this: the app reads Jira itself. */
const USE_TOOLS =
  'Use Relay’s MCP tools (get_issue, get_issue_comments, search_issues, list_issues, search_jira…) to read Jira.';

/**
 * Open in… (docs/open-in-apps.md): `agents.open` starts a conversation in
 * an outside AI app: a short prompt (a skill or the user's words, the
 * subject in a line, and to read the rest with Relay's MCP tools), in the
 * subject's repository. The link only writes the prompt; the app never sends it. When no
 * app takes the link, the prompt is copied instead. Either way the chat
 * gets a note of it (`agents.logHandoff`).
 */
export function registerAgents(
  context: AppContext,
  { queries }: { queries: Queries },
) {
  const { commands, stores, outbound } = context;
  const prefs = () => stores.get('app.preferences');

  commands.handle('agents.open', async (params, origin) => {
    const { target } = params;
    const settings = prefs();
    const skill = params.skillId
      ? (queries.skills({}).data.find((r) => r.id === params.skillId) ?? null)
      : null;

    const tags = params.tags ?? [];
    // Claude Code set to open in Relay: no app, no link. The `claude`
    // command answers unseen, in the chat, with Relay's own tools.
    const via = agentCli(target, settings.claudeCodeIn);
    if (via) {
      const text = params.text?.trim() || (skill ? undefined : ASK_AS_IT_IS);
      const { conversationId: chat } = params;
      if (!chat) {
        const started = await commands.run(
          'assistant.startChat',
          {
            ...(tags.length > 0 ? { tags } : {}),
            ...(params.scope ? { scope: params.scope } : {}),
            ...(skill ? { skillId: skill.id } : {}),
            ...(text ? { text } : {}),
            via,
          },
          origin.window,
        );
        return {
          status: 'asked' as const,
          conversationId: started?.conversationId,
        };
      }
      if (skill) {
        await commands.run(
          'assistant.runSkill',
          {
            skillId: skill.id,
            conversationId: chat,
            ...(text ? { text } : {}),
            via,
          },
          origin.window,
        );
      } else {
        await commands.run(
          'assistant.send',
          { conversationId: chat, text: text ?? ASK_AS_IT_IS, via },
          origin.window,
        );
      }
      const conversationId = chat;
      return { status: 'asked' as const, conversationId };
    }
    // One tag: the issue it's for (a skill's answer goes there).
    const issueKey = tags.length === 1 ? tags[0] : null;
    const project = tagsProject(tags) ?? scopeProject(params.scope);
    const folder = AGENT_TARGETS.find((info) => info.target === target)
      ?.usesFolder
      ? pickFolder(
          settings.repositories,
          settings.projectRepos,
          project,
          params.repoId,
        )
      : null;
    if (folder && 'choose' in folder) {
      return { status: 'needsRepo' as const, repos: folder.choose };
    }
    if (folder && params.repoId && project) {
      // The pick holds for the project, as the Assistant's does.
      await commands.run(
        'settings.set',
        {
          key: 'projectRepos',
          value: { ...settings.projectRepos, [project]: [params.repoId] },
        },
        origin.window,
      );
    }

    const ask = [
      skill ? outsideRequest(skill, issueKey) : '',
      params.text?.trim() ?? '',
    ]
      .filter(Boolean)
      .join('\n\n');
    const subject = subjectLine(queries, tags, params.scope, ask !== '');
    const prompt = fit(
      [ask, subject, USE_TOOLS].filter(Boolean).join('\n\n'),
      promptCap(target, settings.claudeCodeIn),
    );

    const handOff = async (status: 'opened' | 'copied') => {
      const ask =
        skill?.name ??
        params.text?.trim().split('\n')[0].slice(0, ASK_MAX) ??
        undefined;
      const conversationId = await commands.run(
        'agents.logHandoff',
        {
          conversationId: params.conversationId,
          title: ask,
          handoff: {
            target,
            status,
            ...(folder ? { folder: folder.name } : {}),
            ...(ask ? { ask } : {}),
            prompt,
            params: {
              ...(tags.length > 0 ? { tags } : {}),
              ...(params.scope ? { scope: params.scope } : {}),
              ...(params.skillId ? { skillId: params.skillId } : {}),
              ...(params.text ? { text: params.text } : {}),
              ...(folder ? { repoId: folder.id } : {}),
            },
          },
        },
        origin.window,
      );
      return { status, conversationId };
    };

    const url = agentLink(target, {
      prompt,
      folder: folder?.path,
      claudeCodeIn: settings.claudeCodeIn,
    });
    // The apps' own schemes open from here only; https (ChatGPT) goes
    // through `app.openExternal` as every other link does.
    const link = checkLink(url, { schemes: AGENT_SCHEMES });
    if (!link || !AGENT_SCHEMES.includes(new URL(link.href).protocol)) {
      await commands.run('app.openExternal', { url }, origin.window);
      return handOff('opened');
    }
    // No app registered for the link: the prompt is still useful.
    if (!outbound.appFor(link)) {
      await commands.run('app.copyText', { text: prompt }, origin.window);
      await commands.run(
        'app.toast',
        {
          message: `${agentLabel(target)} isn’t installed here, so Relay copied the prompt.`,
        },
        origin.window,
      );
      return handOff('copied');
    }
    await outbound.open(link);
    return handOff('opened');
  });

  /** An issue's project, from the stored issue. */
  const projectOf = (key: string) =>
    queries.issueDetails({ key }).data?.issue.projectKey ?? null;

  /** The project the tags share, when they're one project's. */
  const tagsProject = (tags: string[]) => {
    if (tags.length === 0) return null;
    const projects = new Set(tags.map(projectOf));
    return projects.size === 1 ? [...projects][0] : null;
  };

  /** The project a scope is about, when it's one project's. */
  const scopeProject = (scope: ConversationScope | undefined) => {
    if (scope?.kind === 'project') return scope.key;
    if (scope?.kind === 'jql') {
      return (
        /^project\s*=\s*"?([A-Z][A-Z0-9_]*)"?$/i.exec(scope.jql.trim())?.[1] ??
        null
      );
    }
    return null;
  };
}

/**
 * The folder to open in: the one picked, else the project's last pick,
 * else the only linked repository; several possible: the user chooses.
 */
function pickFolder(
  repositories: Repository[],
  projectRepos: Record<string, string[]>,
  project: string | null,
  repoId: string | undefined,
): Repository | { choose: { id: string; name: string }[] } | null {
  if (repositories.length === 0) return null;
  const byId = (id: string) => repositories.find((repo) => repo.id === id);
  if (repoId) return byId(repoId) ?? null;
  const last = projectRepos[project ?? ANY_PROJECT] ?? [];
  const lastRepo = last.length === 1 ? byId(last[0]) : undefined;
  if (lastRepo) return lastRepo;
  if (repositories.length === 1) return repositories[0];
  return {
    choose: repositories.map((repo) => ({ id: repo.id, name: repo.name })),
  };
}

/**
 * What it's about in a line: the app reads the rest with Relay's tools.
 * `asked`: the prompt already says what to do, so this only names it.
 */
function subjectLine(
  queries: Queries,
  tags: string[],
  scope: ConversationScope | undefined,
  asked: boolean,
) {
  if (tags.length > 0) {
    const issues = tags.map((key) => {
      const summary = queries.issueDetails({ key }).data?.issue.summary;
      return summary ? `${key}: ${summary}` : key;
    });
    return `${asked ? 'About' : 'Work on'} ${issues.join('; ')}.`;
  }
  if (scope?.kind === 'rule') {
    const name = gatherRuleContext(queries, scope.id)?.rule.name;
    return `About the rule ${name ? `“${name}” ` : ''}(id ${scope.id}). Read it with get_rule.`;
  }
  return scope ? scopeText(scope) : '';
}

/**
 * A skill's ask for an outside app: its prompt, and where the answer goes
 * in words the user acts on (the app can't save it into Jira by itself).
 */
function outsideRequest(skill: Skill, issueKey: string | null) {
  const where = pasteInstruction(skill.target, issueKey);
  return where ? `${skill.prompt.trim()}\n\n${where}` : skill.prompt.trim();
}

function pasteInstruction(target: Skill['target'], issueKey: string | null) {
  const on = issueKey ? ` of ${issueKey}` : '';
  switch (target.kind) {
    case 'comment':
      return `Write it as a comment${issueKey ? ` on ${issueKey}` : ''}, ready to paste.`;
    case 'description':
      return `Write it as the new description${on}, ready to paste.`;
    case 'field':
    case 'namedField':
      return `Write it as the field “${target.fieldName}”${on}, ready to paste.`;
    default:
      return null;
  }
}

/** Cut to `max` characters, marking the cut. */
const fit = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 2)}\n…`;
