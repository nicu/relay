// How the fake Jira refuses: a status and Jira's error body.

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`${status}`);
  }
}

/** Jira's error body: `errorMessages` and per-field `errors`. */
export const jiraError = (
  status: number,
  messages: string[],
  errors: Record<string, string> = {},
) => new HttpError(status, { errorMessages: messages, errors });
