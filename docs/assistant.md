# Assistant

The Assistant drafts text about an issue from the issue itself and the code written for it. Its first job is **test instructions** for a QA tester: what changed, preconditions, steps with expected results, edge cases, regressions to check, open questions.

It runs a language model you choose (a local one by default), reads the project's linked repository through read-only tools, and hands back a draft. Nothing reaches Jira until you press **Post as comment**, which goes through the same mutation, outbox and undo as a comment typed in the composer.

The Assistant is optional. Draft test instructions is always in an issue's menu and ⌘K, so it can be found; until a model is chosen (Settings › Model › Provider is Off) or the project has a linked repository, a run fails at once and its card says what to set, with a button to Settings.

## Setup

1. Run a server with an OpenAI-compatible API, on this computer or remote, and load a model that supports tool calls with a context of 32k tokens or more. Small models often ignore tools or the output format, and a smaller context cuts long diffs silently.
2. Settings › Model: Provider **OpenAI-compatible**, the server's base URL as Endpoint (usually ending in `/v1`), press **Test**, then pick the model from the list. A remote endpoint can take an API key, which is stored in the keychain (`assistant.apiKey`), never in preferences. The key is sent only over https, or over http to this computer (localhost, `*.localhost`, 127.0.0.0/8, ::1); otherwise Test and runs fail with a message instead of sending it.
3. Settings › Model › Repositories: **Link a repository…**, pick the Jira project, then the local clone of its code. The row shows whether the folder is a git repository.

What leaves the computer: nothing while the endpoint is on this machine. With a remote endpoint, the issue (summary, description, latest comments) and excerpts of the linked repository go to it.

## Running it

- **Draft test instructions** is a command (`issue.draftTestInstructions`): in ⌘K for the issue in focus, and in every issue menu (rows, cards, keys, Related, Inbox rows). It runs `assistant.run { key, job: 'testInstructions' }` in main.
- The run shows on the issue's own **Assistant** tab (after Comments, Activity and Worklogs; a dot while it works), apart from the comments. A new run brings that tab forward. With no run yet, the tab offers Draft test instructions. Edit moves the draft to the comment box and the Comments tab.
  - **Running**: the latest steps ("Reading branch PAY-776", "Searching for applyCoupon", "Outline of Billing.cs"), the time so far, and Cancel.
  - **Done**: the draft as Markdown, "Based on N files · branch" (branch, model, time, files read), and Post as comment, Edit (puts it in the composer), Regenerate, Discard.
  - **Failed**: why, in plain words, Retry and Dismiss; when a model or a linked repository is missing, a button opens Settings › Model on that row.
- Every button runs a command: Post `assistant.postDraft { key }` and Edit `assistant.editDraft { key }` (window, also in ⌘K for the issue while it has a draft; handled by the issue's panel, `useAssistantDraftCommands`), Regenerate and Retry `assistant.run`, Discard and Dismiss `assistant.dismiss`, Cancel `assistant.cancel`, the settings button `settings.open`.
- Post runs `assistant.post { runId }` in main: the comment goes through `issueCommentAdd` (outbox) and the run is forgotten, as one undo step, so undoing the post takes the comment back and brings the draft back.
- Runs live in memory for the session (store `assistant.runs`), so every window sees the same card; the 20 most recently finished are kept, older ones dropped. Starting the same job for an issue that is already running shows that run instead of starting another. A finished run's age counts from when it ended.

## How a run works

1. **Main gathers the issue** from local data (`queries.issueDetails`): summary, type, status, parent or epic, labels, the description (trimmed) and the last six comments. An issue Relay doesn't hold yet fails the run.
2. **Main forks a utility process** (`assistant-worker.cjs`) and sends it the issue, the repository folder and the endpoint. The model, git and ripgrep never run in the main process. A run is stopped after 10 minutes. When a run ends (answered, failed, cancelled, discarded or timed out) main sends the worker `stop`: it aborts the signal every git and ripgrep call runs with, so none outlives it, and exits; main kills it if it's still alive 2 seconds later.
3. **The worker finds the issue's code** by its key:
   - a local or remote branch whose name holds the key as a whole token (`PAY-77` doesn't match `PAY-776`), diffed against the nearest of main, master or develop (`base...branch`);
   - otherwise, or once the branch is merged, the commits whose message mentions the key (up to 30, newest first) and their own diffs.
     Lock files, minified files and secret files are left out; the diff is cut at 60 KB with a note. When nothing mentions the key, the model is told so and works from the issue and the tools.
4. **The model reads and writes.** The prompt holds the issue, the branch, the commits, the changed files and the diff. The model may call tools for up to 12 steps; the last step has no tools and asks for the answer now, so a small model that keeps reading still answers.
5. **The worker answers** with the draft and the files it read; main stores it on the run.

### Tools

All read-only, confined to the linked repository, each result cut at 30 KB:

| Tool         | Does                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| `list_files` | Files under a folder, optionally by glob                                                                      |
| `read_file`  | A text file with line numbers, 300 lines per call                                                             |
| `search`     | ripgrep over the repository (regex; the optional glob filters its results)                                    |
| `outline`    | Classes, functions and methods with signatures and line ranges (tree-sitter: TypeScript, TSX, JavaScript, C#) |
| `git_log`    | Recent commits, optionally for one path                                                                       |
| `git_show`   | One commit's message, files and diff                                                                          |
| `git_diff`   | What head changed since it left base (`base...head`)                                                          |

### Confinement

- Every path is resolved with `realpath` and must stay inside the repository; symlinks out of it are refused.
- Never read, listed, searched or diffed: anything under `.git`, `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`, `id_ecdsa*` (in any case: git pathspecs with `icase`, ripgrep's `--iglob`), files git ignores, binary files (a null byte in the first 8 KB) and files over 1 MB.
- Whether git ignores a file is asked with `git check-ignore`, and only its two answers count: 0 ignored, 1 not. Anything else (git missing, an error) refuses the file.
- The model's glob for `search` never reaches ripgrep, where a later glob could bring back what the secret globs and .gitignore leave out: ripgrep runs with the secret globs only, and its results are filtered by the glob afterwards. Every file it reports passes the same checks as `read_file` before a line of it is shown.
- Revisions must look like plain revisions (no leading `-`, no `rev:path`) and are passed after `--end-of-options`.
- git and ripgrep run through `execFile` with a timeout and the run's abort signal, never through a shell.
- git runs with `-c diff.external= -c core.fsmonitor=false`, and diffs (`show`, `diff`) with `--no-ext-diff --no-textconv`, so a linked repository's config can't run a program. Output over 32 MB is cut and shown with a note.
- A refusal or failure comes back to the model as text, so the run goes on.

## In code

| Where                                                                           | What                                                                                                                                               |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/shared/assistant.ts`                                                       | Types: settings, `RepoMap`, `AssistantRun`, jobs; `latestRunFor`, `isLocalHost`, `endpointUrl`                                                     |
| `src/shared/commands.ts` (Assistant block)                                      | `issue.draftTestInstructions`, `assistant.*`                                                                                                       |
| `src/shared/settings.ts`                                                        | Preferences `assistant` and `repos`; the Model page's rows                                                                                         |
| `src/main/features/assistant.ts`                                                | `registerAssistant`, composed in `src/main.ts`                                                                                                     |
| `src/main/assistant/settings.ts`                                                | Repositories (link, unlink, status), Test connection, API key                                                                                      |
| `src/main/assistant/runner.ts`                                                  | Store `assistant.runs`; run, cancel, dismiss, post; forks and stops the worker                                                                     |
| `src/main/assistant/context.ts`                                                 | The issue as the prompt sees it                                                                                                                    |
| `src/main/assistant/protocol.ts`                                                | Messages between main and the worker                                                                                                               |
| `src/main/assistant/worker.ts`                                                  | The utility process: finds the code, calls the model (`ai` with `@ai-sdk/openai-compatible`), reports steps                                        |
| `src/main/assistant/prompts.ts`                                                 | System prompt per job and the issue prompt                                                                                                         |
| `src/main/assistant/tools/`                                                     | `findIssueCode`, `createCodeTools`, confinement, ripgrep, tree-sitter outlines                                                                     |
| `vite.assistant-worker.config.mts`                                              | Builds the worker to `.vite/build/assistant-worker.cjs`                                                                                            |
| `forge.config.mts`                                                              | Ships `@vscode/ripgrep`, `web-tree-sitter` and three grammars from `tree-sitter-wasms`; unpacks the ripgrep binary and `.wasm` files from the asar |
| `src/renderer/containers/AssistantDraftContainer.tsx`                           | The suggestion card's logic: each button runs a command                                                                                            |
| `src/renderer/hooks/useAssistantDraftCommands.ts`                               | `assistant.postDraft` and `assistant.editDraft`, handled by the issue's panel (it has the composer)                                                |
| `src/renderer/presenters/AssistantDraftPresenter.tsx`, `view/assistantShape.ts` | Drawing the card on the Assistant tab                                                                                                              |

Adding a job: a name in `AssistantJob` and `ASSISTANT_JOBS`, a system prompt in `prompts.ts`, and a command with a palette entry that runs `assistant.run` with it. Adding an outline language: its grammar in `outline.ts` and in `GRAMMARS` in `forge.config.mts`.
