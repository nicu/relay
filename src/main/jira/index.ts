// Jira Cloud access for the main process. Electron-free and stateless: callers
// pass credentials in and persist what comes out (tokens, site, account).
// Live connection state lives in features/jira-connection.ts.

export {
  createTokenClient,
  normalizeSiteUrl,
  verifyApiToken,
  type ApiTokenCredentials,
} from './api-token';
export { type JiraClient } from './client';
export { fetchAssignedIssues, isOfflineError } from './issues';
export { fetchWeekWorklogs } from './worklogs';
export { fetchStatusHistory } from './status-history';
export {
  BULK_FETCH_SIZE,
  chunk,
  fetchIssueDetails,
  fetchIssueDetailsBatch,
  fetchRemoteLinks,
} from './issue-details';
export { fetchIssueDevelopment } from './development';
export {
  fetchEpicChildren,
  fetchEpicsChildren,
  fetchChangedIssues,
  EPICS_PER_SEARCH,
  fetchTriage,
  fetchProjectDone,
  fetchProjectIssues,
  fetchProjectEpics,
  fetchReleaseIssues,
  jqlSyntaxError,
  lookupIssueKey,
  searchJiraText,
  searchJql,
  searchJqlPage,
} from './jql';
export { fetchInboxActivity, fetchInvolvedKeys, fetchWorkedOn } from './inbox';
export {
  fetchCustomFields,
  findSprintField,
  findStartDateField,
  findStoryPointsFields,
  findTestStepsField,
  type SiteField,
} from './fields';
export { fetchAccount } from './profile';
export {
  JiraAuthError,
  toJiraAuthError,
  type JiraAuthErrorCode,
} from './errors';
// OAuth browser sign-in and sessions, through the token broker.
export {
  createOAuthClient,
  createOAuthSession,
  startSignIn,
  JIRA_CALLBACK_URL,
  JIRA_SCOPES,
  type OAuthSession,
  type SignIn,
  type SignInResult,
} from './sign-in';
export { oauthConfigured } from './oauth-config';
