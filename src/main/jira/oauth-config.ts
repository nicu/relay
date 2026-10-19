// The OAuth app the browser sign-in uses (docs/auth-broker.md). Neither is
// a secret: the client id shows in the consent page's address, and the
// broker holds the client secret.

/** The Atlassian OAuth 2.0 (3LO) app's client id. */
export const OAUTH_CLIENT_ID = 'ouJlfiGb1keFghAMU1lyKUYnyEYSHYv4';

/** The token broker (server/auth-broker), with no trailing slash. */
export const AUTH_BROKER_URL =
  'https://jira-assistant-auth-broker.nicolae-ciocan.workers.dev';

/** Whether this build can sign in through the browser. */
export const oauthConfigured = () => !!OAUTH_CLIENT_ID && !!AUTH_BROKER_URL;
