# Assistant

The Assistant is an agent you talk to about an issue, or about your work in general. It reads the issue, its comments and rich-text fields, its epic, and the code written for it in the linked repositories, and answers in a conversation. Recipes ([recipes.md](recipes.md)) are its reusable jobs: Test instructions, Release notes, Description from code, and your own.

It runs a language model you choose (a local one by default), reads repositories through read-only tools, and hands back drafts. Nothing reaches Jira until you press **Post as comment** or **Save to field**, which go through the same mutations, outbox and undo as an edit made by hand.

The Assistant is optional. Recipes are always in an issue's menu and ⌘K, so they can be found; until a model is chosen (Settings › Model › Provider is Off), a turn fails at once and says what to set, with a button to Settings.

## Setup

1. Run a server with an OpenAI-compatible API, on this computer or remote, and load a model that supports tool calls with a context of 32k tokens or more. Small models often ignore tools or the output format, and a smaller context cuts long diffs silently.
2. Settings › Model: Provider **OpenAI-compatible**, the server's base URL as Endpoint (usually ending in `/v1`), press **Test**, then pick the model from the list. A remote endpoint can take an API key, which is stored in the keychain (`assistant.apiKey`), never in preferences. The key is sent only over https, or over http to this computer (localhost, `*.localhost`, 127.0.0.0/8, ::1); otherwise Test and turns fail with a message instead of sending it.
3. Settings › Model › Repositories: add the local clones of your code, each with the Jira projects it serves ([settings.md](settings.md)).

What leaves the computer: nothing while the endpoint is on this machine. With a remote endpoint, the context the conversation gives (the issue, its comments and fields, the epic), excerpts of the repositories it reads and, in a general conversation, what Relay's data tools return go to it.

## Where it shows

- An issue's **Assistant** tab: its conversation, with the issue's recipes as quick starts while it's empty and a Run row once it has started, and an Ask box under it.
- **Ask the Assistant ▸** in every issue menu: the issue's recipes, Open conversation, Edit recipes (`issue.askAssistant` opens the same as a menu). With one issue selected, ⌘K lists each recipe ("Test instructions for PAY-12", `issue.runRecipe`), Open the Assistant conversation, and Post or save the Assistant's draft while one waits.
- The **Assistant** page (⌘5): every conversation, New conversation (a general one with a scope), and Recipes.
- **Inbox**: a draft a rule asked for ("Test instructions ready to review"), which opens the conversation ([rules.md](rules.md)).

## Conversations

- Every issue has a conversation on its **Assistant** tab; general conversations have a scope instead (a set of issues, an epic, My work, a sprint, a JQL query). The Assistant page lists them all, searchable and filtered by issue, general and scheduled (started by a rule).
- Conversations live in the app's database (tables `conversations`, `conversation_messages`) and survive restarts. Messages are the user's (a question, or a recipe's name when one ran), the Assistant's answers, and the tool calls each answer made (kept for the next turn's history, not drawn).
- A conversation's **context chips** say what the model is given: the issue (its fields and description), comments, rich-text fields, the epic, code. A recipe gets the chips it reads; the epic only when its chip is on.
- Its **Repositories** picker: **Auto** (the issue's project's repositories where a branch or commit names the key; else those its components or labels map to; else all of the project's, and the answer says so), or ticked repositories.
- An answer to a recipe whose target is a comment, the description or a field carries a **draft**: Post as comment, or Save to the description or the field (`assistant.applyDraft`), Edit (`messageDraftEdit`), Regenerate (`assistant.regenerate`), Discard (`messageDraftState`). A draft is posted or saved once; its message then says so.
- Renaming, the chips and the picker (`conversationUpdate`), deleting (`conversationDelete`, which also stops its turn), editing and discarding drafts are local mutations with undo.

## Turns

- A **turn** is one answer: started by `assistant.send` (a follow-up in plain words), `assistant.runRecipe`, `assistant.startConversation` with a recipe or words, or `assistant.regenerate`. Each returns the turn's id at once; the answer arrives as a message.
- Turns queue and run **one at a time** (a local model serves one request well). The user's own turns go before queued rule and scheduled ones. Store `assistant.turns` holds queued and running turns and the 20 most recently finished: state, steps so far ("Reading branch PAY-776", "Searching for applyCoupon"), the message written, the error and what fixes it (`no-model`, `no-repo`). `activeTurnOf` finds a conversation's turn in progress.
- `assistant.stop` drops a conversation's queued turn or stops its running one; nothing is written. A turn still running after 10 minutes fails.
- A failed turn writes an answer with the reason, so the conversation shows it; the next turns leave it out of the history.
- Running a recipe in a conversation where it's already queued or running for the same origin (the user, or the same rule) returns that turn instead of a second one; a rule's ask is never folded into the user's turn, so it still gets its Inbox item. A recipe drafts only in an issue's conversation (a general one has nowhere to post); its answer is a note.
- The data tools a general conversation calls are checked against their schema first (bounds, defaults), as the MCP server checks them.
- **Rules run recipes headless**: `assistant.runRecipe { recipeId, issueKey, origin: { kind: 'rule', ruleId } }` (or a scope with `{ kind: 'schedule', ruleId }`) needs no window. It runs in the issue's latest conversation, or a new one; a general recipe gets a new conversation with the scope. The rule watches `assistant.turns` for its turn reaching `done` ([rules.md](rules.md)). Nothing is posted automatically.

### Applying a draft

`assistant.applyDraft { messageId, text? }` converts the Markdown (the user's edit, if given) as the comment box does, then: a comment through `issueCommentAdd`; the description through `issueSetField('description')`; a field through `issueSetField(<customfield id>)`; all through the outbox. The draft becomes `posted` or `saved`. From a window it's one undo step: undo takes the write back and the draft returns. Without a window (MCP, a rule) it simply runs.

## How a turn works

1. **Main gathers the context** from local data: for an issue's conversation, `queries.issueDetails` (summary, type, status, parent or epic, labels, components, the trimmed description, the last six comments), `queries.issueRichFields` and the epic's description, as the chips allow. An issue Relay doesn't hold yet fails the turn. The history is the conversation's earlier messages (the newest 40, with the newest 8 tool results), a recipe's request read as its prompt again.
2. **Main forks a utility process** (`assistant-worker.cjs`) and sends it the system prompt, the history, the request, the repository candidates (`repoCandidates`) and, for a general conversation, Relay's data tools. The model, git and ripgrep never run in the main process. When a turn ends main sends the worker `stop`: it aborts the signal every git and ripgrep call runs with, so none outlives it, and exits; main kills it if it's still alive 2 seconds later.
3. **The worker settles the repositories** (`resolveRepos`: Auto's key search, else the mapping, else all candidates with a note) **and finds the issue's code** in each by its key:
   - a local or remote branch whose name holds the key as a whole token (`PAY-77` doesn't match `PAY-776`), diffed against the nearest of main, master or develop (`base...branch`);
   - otherwise, or once the branch is merged, the commits whose message mentions the key (up to 30, newest first) and their own diffs.
     Lock files, minified files and secret files are left out; each diff is cut with a note. When nothing mentions the key, the model is told so and works from the issue and the tools.
4. **The model reads and writes.** The request holds the recipe's prompt (and where its answer goes) or the user's words, then per repository the branch, commits, changed files and diff. The model may call tools for up to 12 steps; the last step has no tools and asks for the answer now, so a small model that keeps reading still answers.
5. **The worker answers** with the text, the files read, the repositories and their branches, how they were chosen, and the tool calls made; main writes the tool calls and the answer (with its draft and basis) in one transaction.

### Code tools

All read-only, each result cut at 30 KB. Every path starts with the repository's name (`storefront/src/app.ts`); an unknown name is refused, and each repository is confined on its own.

| Tool         | Does                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| `list_files` | Files under a folder, optionally by glob                                                                      |
| `read_file`  | A text file with line numbers, 300 lines per call                                                             |
| `search`     | ripgrep over the repository (regex; the optional glob filters its results)                                    |
| `outline`    | Classes, functions and methods with signatures and line ranges (tree-sitter: TypeScript, TSX, JavaScript, C#) |
| `git_log`    | Recent commits, optionally for one path                                                                       |
| `git_show`   | One commit's message, files and diff                                                                          |
| `git_diff`   | What head changed since it left base (`base...head`)                                                          |

### Data tools (general conversations)

A general conversation reads Relay's data through the MCP server's read tools ([mcp-server.md](mcp-server.md)): `search_issues`, `jql_search`, `get_issue`, `list_issues`, `get_worklogs`, `get_inbox`, and the like. They run in main, with the same queries the renderer uses, as a read-only caller, so they work offline and a write tool would refuse; write tools, refreshes, rule runs, approval requests, settings and tabs are left out. Their schemas go to the worker as JSON Schema; each call comes back to main (`tool` → `toolResult`), cut at 30 KB.

### Confinement

- Every path is resolved with `realpath` and must stay inside its repository; symlinks out of it are refused.
- Never read, listed, searched or diffed: anything under `.git`, `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`, `id_ecdsa*` (in any case: git pathspecs with `icase`, ripgrep's `--iglob`), files git ignores, binary files (a null byte in the first 8 KB) and files over 1 MB.
- Whether git ignores a file is asked with `git check-ignore`, and only its two answers count: 0 ignored, 1 not. Anything else (git missing, an error) refuses the file.
- The model's glob for `search` never reaches ripgrep, where a later glob could bring back what the secret globs and .gitignore leave out: ripgrep runs with the secret globs only, and its results are filtered by the glob afterwards. Every file it reports passes the same checks as `read_file` before a line of it is shown.
- Revisions must look like plain revisions (no leading `-`, no `rev:path`) and are passed after `--end-of-options`.
- git and ripgrep run through `execFile` with a timeout and the turn's abort signal, never through a shell.
- git runs with `-c diff.external= -c core.fsmonitor=false`, and diffs (`show`, `diff`) with `--no-ext-diff --no-textconv`, so a linked repository's config can't run a program. Output over 32 MB is cut and shown with a note.
- A refusal or failure comes back to the model as text, so the turn goes on.

## In code

| Where                                                                                    | What                                                                                                                                                   |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/shared/assistant.ts`                                                                | Types: settings, `Repository`, `RepoChoice`, `AssistantTurn`, `TurnOrigin`, `DraftBasis`; `activeTurnOf`, `isLocalHost`, `endpointUrl`                 |
| `src/shared/conversations.ts`                                                            | `Conversation`, `ConversationMessage`, `MessageDraft`, `ContextPart`, scopes, the list's filter and summary                                            |
| `src/shared/commands.ts` (Assistant blocks)                                              | `assistant.*`, `issue.openConversation`, `issue.runRecipe`, `issue.askAssistant`                                                                       |
| `src/main/features/assistant.ts`                                                         | `registerAssistant`, composed in `src/main.ts`                                                                                                         |
| `src/main/assistant/conversations.ts`                                                    | Store `assistant.turns`; the queue; start, send, run a recipe, stop, regenerate, apply a draft; forks and stops the worker; runs data tools            |
| `src/main/db/conversations.ts`                                                           | The tables' repository; `onConversationsRemoved` (a delete stops its turns)                                                                            |
| `src/main/data/conversation-queries.ts`, `conversation-mutations.ts`                     | Queries `conversations`, `conversation`, `issueConversation`; the undoable conversation mutations                                                      |
| `src/main/assistant/context.ts`                                                          | The issue as the prompt sees it, per context chip                                                                                                      |
| `src/main/assistant/prompts.ts`                                                          | The system prompts (issue, general scope), a recipe's request, the code section                                                                        |
| `src/main/assistant/protocol.ts`                                                         | Messages between main and the worker                                                                                                                   |
| `src/main/assistant/worker.ts`                                                           | The utility process: settles repositories, finds the code, replays the history, calls the model (`ai` with `@ai-sdk/openai-compatible`), reports steps |
| `src/main/assistant/repositories.ts`, `tools/resolve.ts`                                 | Repository commands and candidates; Auto's key search (in the worker)                                                                                  |
| `src/main/assistant/tools/`                                                              | `findIssueCode`, `createCodeTools`, confinement, ripgrep, tree-sitter outlines                                                                         |
| `src/main/assistant/settings.ts`                                                         | Test connection, API key                                                                                                                               |
| `src/renderer/containers/ConversationContainer.tsx`, `ConversationComposerContainer.tsx` | The conversation on an issue's Assistant tab and in the Assistant page's panel (docs/ui-structure.md › The Assistant)                                  |
| `src/renderer/containers/AssistantPageContainer.tsx`, `AssistantPanelContainer.tsx`      | The Assistant page: the list of conversations and the open one                                                                                         |
| `src/renderer/hooks/useAssistantCommands.ts`                                             | The window's Assistant commands; the issue menu's Ask the Assistant ▸ entries                                                                          |
| `src/renderer/data/useConversations.ts`                                                  | `useConversations`, `useConversation`, `useIssueConversation`                                                                                          |
| `vite.assistant-worker.config.mts`                                                       | Builds the worker to `.vite/build/assistant-worker.cjs`                                                                                                |
| `forge.config.mts`                                                                       | Ships `@vscode/ripgrep`, `web-tree-sitter` and three grammars from `tree-sitter-wasms`; unpacks the ripgrep binary and `.wasm` files from the asar     |

Adding a job: a recipe ([recipes.md](recipes.md)), not code. Adding an outline language: its grammar in `outline.ts` and in `GRAMMARS` in `forge.config.mts`.
