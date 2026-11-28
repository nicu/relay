// The Jira connection: signing in through the browser (OAuth) or with an
// API token, reconnecting, disconnecting (features/jira-connection.ts).

import { z } from 'zod';
import { command, noInput } from '../../operations';

export const JIRA_COMMANDS = {
  /** Signs in through the browser (OAuth): opens Atlassian's consent page. */
  'jira.signIn': command({
    host: 'main',
    title: 'Connect',
    input: noInput,
  }),
  /** Opens the consent page of the sign-in in progress again. */
  'jira.reopenBrowser': command({
    host: 'main',
    title: 'Open browser again',
    input: noInput,
  }),
  /** Stops waiting for the browser. */
  'jira.cancelSignIn': command({
    host: 'main',
    title: 'Cancel',
    input: noInput,
  }),
  'jira.createToken': command({
    host: 'main',
    title: 'Create API token…',
    input: noInput,
  }),
  'jira.enterToken': command({
    host: 'main',
    title: 'Enter API token…',
    input: noInput,
  }),
  'jira.connectWithToken': command({
    host: 'main',
    title: 'Connect',
    // Trimmed and checked by the handler, which shows what's missing.
    input: z.object({
      site: z.string(),
      email: z.string(),
      apiToken: z.string(),
    }),
  }),
  'jira.backToStart': command({
    host: 'main',
    title: 'Back',
    input: noInput,
  }),
  /**
   * Signs in again the way the account did (the browser, or its token), in
   * the setup window; the app keeps working meanwhile.
   */
  'jira.reconnect': command({
    host: 'main',
    title: 'Reconnect to Jira…',
    input: noInput,
  }),
  'jira.disconnect': command({
    host: 'main',
    title: 'Disconnect from Jira',
    input: noInput,
  }),
};
