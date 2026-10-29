import type { JiraAccount } from '../../shared/jira-connection';
import type { JiraClient } from './client';

interface AtlassianMe {
  account_id: string;
  name?: string;
  nickname?: string;
  picture?: string;
  email?: string;
}

/**
 * The signed-in Atlassian account. Prefers the identity API (`read:me`) for
 * the profile picture; falls back to Jira's own user record.
 */
export async function fetchAccount(
  accessToken: string,
  client: JiraClient,
): Promise<JiraAccount> {
  try {
    const response = await fetch('https://api.atlassian.com/me', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    if (response.ok) {
      const me = (await response.json()) as AtlassianMe;
      return {
        id: me.account_id,
        name: me.name ?? me.nickname ?? 'Atlassian user',
        avatarUrl: me.picture,
        email: me.email || undefined,
      };
    }
  } catch {
    // Fall through to Jira's record.
  }
  const user = await client.myself.getCurrentUser();
  return {
    id: user.accountId ?? '',
    name: user.displayName ?? 'Jira user',
    avatarUrl: user.avatarUrls?.['48x48'],
    email: user.emailAddress || undefined,
  };
}
