# Email

Mail as a source beside Jira, to close the gap of conversations that happen outside it: Relay reads the mail the user picks, works out what each message asks and which issues it's about (docs/plans/text-analysis.md), puts what needs the user in Inbox through rules, and proposes the Jira changes it implies (a new issue, a comment, a link, a status) for the user to approve. Nothing about the mailbox changes, and no mail ever reaches a model.

## Decisions

- **Into Relay only.** Relay never sends, moves, flags, marks read or deletes mail. Out of Relay there is only `mailto:` (an _Email this issue_ command opening the user's mail client), later.
- **One account, Gmail, read-only by its credential.** The Gmail API with the `gmail.readonly` scope only, so even a stolen token can't send, delete or change anything. No IMAP and no app passwords: Gmail's only IMAP scope is full access, and an app password is full access that skips 2-step verification. `postal-mime` (no dependencies) for MIME. The sync core (envelopes, intake, threads, analysis) is provider-neutral behind an adapter, so Microsoft 365 can come later through Graph with `Mail.Read` (read-only too). The schema is keyed by account so a second one needs no rewrite. The IMAP client built first (`imapflow`) is gone: Microsoft 365 would come through Graph, not IMAP.
- **A Workspace Internal OAuth app**: Relay is for a team in one Google Workspace. The organisation owns the Google Cloud project; its consent screen is Internal, so only accounts in that domain can sign in, Google doesn't verify it (even for a restricted scope), and sign-ins don't expire weekly.
- **Main owns it**, as Jira: a `registerMail(context)` feature, SQLite in main, the renderer reading through data hooks and changing things only by running commands (docs/commands.md, docs/data-layer.md).
- **Opt-in, in two stages**: the user picks folders to watch (INBOX is fine); **intake rules** decide which of their messages Relay reads at all; **Inbox rules** decide which of those reach Inbox. Without an intake rule nothing is read.
- **Mail is untrusted text from strangers.** It is shown only as plain text, never as HTML; patterns that read it run in linear time; and no model ever sees it (The LLM boundary).

## Connection and security

- **Settings › Mail**: Sign in with Google, the labels to watch, how far back to read on connecting (30 days by default), Check now, and Disconnect. No server, port or password fields.
- **The client ID ships in the build** (a build-time setting with the organisation's Desktop OAuth client; the "client secret" Google issues desktop clients isn't confidential and ships with it). It is no secret: an Internal app refuses accounts outside its domain.
- **Sign-in** in the system browser: authorization code with PKCE and a loopback redirect to a random port on `127.0.0.1`, no auth broker. After it, Relay reads the account's address (`users.getProfile`) and refuses one outside the app's domain, in plain words.
- **Tokens**: the refresh token only in the OS credential store (`src/main/secrets.ts`); the access token only in memory, refreshed when it expires; neither in SQLite, the renderer or a log. Every request over HTTPS to Google's API hosts only.
- **Revoked access** (an admin, a password change, the app removed in the Google Account): Settings and the title bar say _Sign in to Gmail again_; nothing stored is lost and the next sync catches up.
- Store `mail.status`: `{ connected, account?, folders[], syncing, lastSyncAt?, error? }` for the title bar and Settings (`folders` are the watched labels).
- **Disconnect** revokes the token at Google, then deletes everything mail left locally: messages, threads, analyses, links, proposals (after a confirm), and the token.

## Sync

- **Labels as folders**: the watched ones (INBOX by default, or a label such as `Relay` a Gmail filter applies); the user's replies come from the `SENT` label. Threads are Gmail's own thread ids.
- **Envelopes first.** For every message under a watched label Relay fetches only its headers (`messages.get` with `format=metadata`: From, To, Cc, Subject, Date, Message-ID, In-Reply-To, References). Intake rules run on that.
- **Bodies only for what intake picks** (`format=raw`, parsed with `postal-mime`): the text parts (HTML only when there's no text part), never attachments; an attachment's name and size are listed and its content fetched only when the user opens it.
- **Polling, no push**: the change history (`history.list` from the stored `historyId`) every 2 minutes while Relay runs and every 5 minutes while no window is focused, and at once on launch, on wake and on _Check now_ (⇧⌘M). A poll with no changes is one small request. A `historyId` too old for Google (404) reads the watched labels' envelopes again. Live push (Gmail's `watch` through Cloud Pub/Sub) is a later option.
- **The first connect** reads the chosen days back (`messages.list` per label with `after:`). Like a first Jira sync, it never proposes and never notifies; its matches show in Inbox quietly.
- **Sent** is read as envelopes only, and only those that answer a thread Relay already tracks are kept: the user's reply marks the thread's action as answered.
- **Removed on the server, removed here**: a message deleted, or no longer under a watched label, loses its body and analysis in Relay; a thread linked to an issue keeps a stub (subject, sender, date, its links) shown as `Message no longer available`.
- Offline: nothing is lost; the next poll reads what came meanwhile. Errors back off; Google's rate limits (429, `rateLimitExceeded`) wait as Google says.

## Gmail setup (once, by the Workspace admin)

1. **A project** in the organisation's Google Cloud (console.cloud.google.com › New project, under the organisation).
2. **Enable the Gmail API** (APIs & Services › Library › Gmail API › Enable).
3. **The consent screen** (Google Auth Platform › Branding and Audience): app name `Relay`, user type **Internal**; under Data Access add the scope `https://www.googleapis.com/auth/gmail.readonly` and nothing else.
4. **A client** (Clients › Create client): type **Desktop app**, name `Relay`. Its client ID (and the secret Google shows with it) go into Relay's build config: `RELAY_GOOGLE_CLIENT_ID`, `RELAY_GOOGLE_CLIENT_SECRET` and, to refuse other domains, `RELAY_GOOGLE_DOMAIN` (the environment or `.env.local` when building, `npm run make` / `npm run publish`).
5. **If the organisation restricts third-party apps** (Admin console › Security › Access and data control › API controls): add the client ID as a **Trusted** app, for the whole organisation or the team's group.
6. Each teammate then signs in from Settings › Mail with their own Workspace account; nobody shares a token.

## Intake rules

- A rule kind of its own, **When mail arrives**, in Rules with the same editor, sentence and dry run (docs/rules.md).
- Fields: folder, from, sender's domain, to, cc, subject. Operators `is`, `isNot`, and two new ones for text: `contains` (case-insensitive) and `matches`, a glob (`*@client.com`, `[PAY]*`; `*` and `?` only, no user regex), `startsWith` and `endsWith`, each with its negation (`notContains`, `notStartsWith`, `notEndsWith`, `notMatches`), to leave out an app's confirmation mail. Action: **Analyse**, and the usual Stop.
- The dry run reads the stored envelopes of the last 30 days: "picks 42 of 1 310 messages".
- A message no rule picks keeps only a small envelope row (so it isn't checked again); its body is never downloaded. When rules change, newly picked messages in the window are fetched; ones no longer picked lose their body and analysis, unless linked (then a stub).

## Messages and threads

- **Plain text only**: main reduces HTML to text itself (paragraphs, lists, a link as `text (url)`, quoted blocks marked); the renderer never gets mail HTML, so no scripts, remote images or tracking pixels. Links open through the existing external-link confirmation.
- **Threads** from Message-ID, In-Reply-To and References (Gmail's thread id when there); failing those, the same subject (without `Re:`, `Fwd:`, `[tags]`) among the same people within 30 days.
- **Each message analysed** (docs/plans/text-analysis.md) with quoted replies and signatures stripped, so a message says only what it adds.
- **Each thread rolls up**: its references (the union, tier 1 first), its latest urgency and tone, the open action (the latest message from someone else that asks the user, until the user answers it, a later message says it's done, or Done), the nearest due date, its gist (the latest message's main ideas).
- Tables (new migrations, appended): `mail_accounts`, `mail_folders` (path, role watch/sent, UIDVALIDITY, last UID), `mail_messages` (envelope, intake state picked/skipped, thread, removed), `mail_bodies` (text, size, attachment list), `mail_threads` (the roll-up), `mail_links` (thread, target kind and id, tier, state auto/confirmed/dismissed, evidence). Analyses in `text_analyses`.

## Rules and Inbox

- A rule scope **`message`** for Inbox rules on mail: from, sender's domain, subject (`contains`, `matches`), action required, urgency, tone, due (within N days, overdue), references (has issue, epic, component), linked issue. The same analysis fields on Jira comment events.
- One Inbox item per thread, not per message, in a new Inbox group (`mail`), its line built from fixed sentences as Inbox's others are (`Ana asks you to confirm the rollout · due Fri · PAY-404`). Done clears it; the user's reply clears it when the rule says so (the default).
- **A default rule** on connecting: action required → Inbox. The user can change or drop it.
- **Why is this here?** quotes the evidence: the asking sentence, the deadline phrase, the matched key.

## Proposals

- A rule action **Propose…** turns what a mail implies into a change waiting for the user, stored with the Jira asks (`rule_asks`, the action's JSON carrying `propose { … }`) and shown in Inbox's Asks first, as MCP requests are:
  - **Create issue**: made as a draft issue (`D-…`, docs/data-layer.md › Draft issues) in the project, type and epic the rule names or the references point to; **Approve** publishes it, **Edit** opens the draft, **Dismiss** discards it.
  - **Comment** on the issue the thread references (tier 1 or a confirmed link only).
  - **Link** the thread to a tier 2 or 3 suggestion.
  - **Move** the linked issue to a status, or **set a field**, as the rule names.
- **Approve** runs it as the user's own action: `useMutation`, the outbox, undoable. **Edit** opens the text or the draft first. **Dismiss** drops it.
- Each message proposes at most once per rule; a first connect never proposes; a dry run never does.
- **Text from extraction only**: a title from the subject (without `Re:`, `Fwd:`, tags), the main ideas quoted, `From: sender · date`. No model writes it. The user may ask the Assistant to improve the text once it's in the proposal's editor; the Assistant sees only that editor's text, which the user chose to send to Jira.
- The same flows by hand, from the Mail page, a thread's menu and ⌘K: `mail.createIssue`, `mail.comment`, `mail.link`, `mail.confirmLink`, `mail.dismissLink`.

## Linking

- Tier 1 references link a thread at once, locally. Tier 2 and 3 are suggestions with **Confirm** and **Dismiss** (one key each); dismissed ones don't come back for that thread.
- A link is **local**: Jira learns of a conversation only through a comment the user approves. No remote links (a mail has no URL Jira could open).

## UI

- **Mail** in the sidebar (`nav.mail`), a page like My work and Inbox: the shared virtual list, one row per thread (sender, subject, gist, chips for Action, urgency, Due, linked keys), the same keyboard navigation, key hints, context menus and persisted view state. The side panel shows the thread: each message as text, its evidence highlighted, references to confirm, proposals waiting.
- **Conversations** in an issue's rail: the threads linked to it, newest first, each opening on the Mail page.
- Every action is a command with a palette entry and a shortcut (docs/commands.md): `mail.connect`, `mail.disconnect`, `mail.sync`, `mail.openThread`, `mail.markDone`, `mail.reanalyse`, and the ones above.

## The LLM boundary

- **No model ever reads a mail.** The Assistant and MCP get `MailFacts` only (docs/plans/text-analysis.md › The result): signal values, due, keywords, references, the sender's domain, dates. Never the subject, the body, a sentence or an evidence text. There is no switch that widens it.
- **MCP**: mail tools (`list_mail_threads`, `get_mail_facts`) return `MailFacts` with thread ids and linked keys, behind their own preference (`mcpMailFacts`, off by default, even with MCP on).
- **The Assistant**: an issue's context lists the `MailFacts` of the threads linked to it.
- What a model decides from facts (which epic, new issue or update) comes back as a proposal, never as a write.

## Build order

1. The analyzer on Jira comments and descriptions: no mail yet, its fields in the rules, its fixtures.
2. Connecting, envelopes, intake rules, bodies, threads, the Mail page.
3. The `message` rule scope, the Inbox group, the default rule.
4. Linking and Conversations; proposals.
5. Sent tracking; `MailFacts` for MCP and the Assistant.

## Later

- Microsoft 365 through OAuth (PKCE); more than one account.
- _Email this issue_ through `mailto:`; sending through SMTP is its own plan.
- Changing the mailbox (mark read, move) as an opt-in action.

## As built: the backend (deviations)

- **Tables**: `mail_messages` is keyed by folder, UIDVALIDITY and UID (`uid_validity` is a column), so a stub kept under an old UIDVALIDITY never collides with the folder read again. `mail_folders.role` has a third value, `off`: a folder no longer watched, kept while its messages are a linked thread's stub. `mail_accounts.backfilled_at` marks the end of the first connect's read (`initial` until then).
- **Settings** (the IMAP build; now As built: Gmail): preference `mail` (`MailSettings`: host, port, user, folders, backfill days) can't be set from a window (`MAIN_ONLY_PREFERENCES`): only `mail.connect` (which tests first) and `mail.setFolders` change it. The connection itself uses the account row, so Reset settings doesn't move it. One more command, `mail.listFolders`, lists the server's folders for the folder picker. `mail.disconnect` has no palette row: it deletes at once, so Settings confirms first. `mail.sync` is ⇧⌘M.
- **Status**: `mail.status.connected` is the session being open now; `account` says one is set up.
- **Intake**: mail the Jira site sends itself (from its host, `jira@acme.atlassian.net`) is never read, whatever the rules: Relay has the change from Jira, and reading it too brought it to Inbox twice. Stored mail is decided again once at start (and whenever the rules or the site change), so what was picked before lets go. A new rule's Preview places it first, as `rules.check` does; `rules.check` says nothing for a mail rule (its dry run is `mailIntakePreview`). A matching rule without Analyse and with Stop keeps a message out. Skipped envelopes are let go after 90 days unless their thread is tracked or linked (the folder's last UID already keeps them from being read again).
- **Sent**: a reply counts only for a thread with a picked message; it's kept as an envelope (`intake` skipped) and sets `answered_at`. A thread reads as a stub (`removed`) only when every message, the user's replies too, is gone.
- **The analyzer's seam**: `registerMail` returns `MailService { onMailStored(hook), onMailDropped(hook), repository }`; `onMailStored(messageId, { initial })` runs after each picked body is stored, `onMailDropped(ids)` when bodies go (removed, no longer picked, Disconnect).

## As built: the UI

- **Settings › Mail** (the IMAP build; now As built: Gmail) (section `mail`, rows `{ type: 'mail', part }`, `SettingsMailContainer`): server and port, user name and Read back (7 / 14 / 30 / 90 days) are typed into the window (a local draft) until Test & connect sends them with the app password (`mail.connect`, which tests first); the password lives only in its field until sent, then the field empties and says "Stored in the keychain". Status (`mail.status` in words) with Check now; Watch, a menu of the server's folders (`mail.listFolders`) that runs `mail.setFolders`, the last one kept; Disconnect, a `danger` row whose confirm says everything mail stored here goes. No TLS option.
- **Mail page** (`mail`, `nav.mail` ⌘8, Go › Mail; in the sidebar once an account is set up): `MailPageContainer` on `IssuesViewLayout` with `ListPageHeaderPresenter` (Mail menu: Check Mail, Edit Intake Rules…, Mail Settings…; `All | Action`, kept as `relay.mail.filter`), one `VirtualListContainer` row per thread (`MailThreadRowPresenter` on `EntryRow`: subject, `StatePill` chips for Action, Urgent and Due, linked keys as `IssueKeyPresenter`s, sender and gist), the key strip (`useListHints` without the issue keys), a row menu, and ⌘K's selection `mailThread` (plus `issue` for its linked keys). The open thread is `useMailCursor` (per window), kept for the next launch with the Inbox item and the list's issue (`useRememberSelection`, `app.place.mailThread`).
- **Its side panel** (`MailThreadContainer`, no Assistant side: no model reads mail): Linked (`RailSection` + `RailListContainer`: each link with its tier, `Suggested` ones with Confirm and Dismiss on the heading for the first, and on every row's menu; Remove Link for the others), then the messages as a `ThreadListContainer` of `ThreadEntryPresenter`s: recipients, the text as plain text (`marked` runs: once analysed, the cleaned text the analysis read, with the asking sentence, the deadline and the references in `ProseMark`; the header's subject marks the evidence found in it, `Span.inSubject`, moved past `Re:` and tags; both through `MarkedTextPresenter`), attachments by name and size, `Message no longer available` for a removed one.
- **Links**: `mail.confirmLink` (⌥L) and `mail.dismissLink` (⌥K), window commands on the open thread's first suggestion or the link named, run `mailLinkConfirm` / `mailLinkDismiss` (data/mail-mutations.ts): local, undoable, undo reopening the thread.
- **Rules editor**: a mail rule has Options (Stop, by `canStop`), its text rows' fields hint the operator (`A pattern like *@client.com`). No Preview section: the dry run (`mailIntakePreview`) is for the Assistant's rule tools. Its dialog (`rules.openDraft`) creates a mail or message rule once its If has a condition.
- **Conversations** in an issue's rail (after Links; only with threads): `issueMailThreads { key }` (links to it as an issue or epic, auto or confirmed, newest first), each row running `mail.openThread`.

## As built: analysis, rules and Inbox (deviations)

- **Message rules** are a When of their own, `when.kind: 'message'` (_When mail is read_), not more actions on intake rules: intake decides on envelopes before any body is read, these after the analysis. Fields: the envelope's (`mailFrom`, `mailFromDomain`, `mailSubject`, `mailTo`, `mailCc`, `mailFolder`), the analyzer's (scope `analysis`, also offered in change rules' What happened for comments and mentions: `actionRequired`, `urgency`, `tone` of kind `signal`; `due` with `within` N working days, `overdue`, empty; `references`, _Mentions_: issue and epic keys, component, label and version names, tiers 1 and 2) and `linkedIssue`. Actions Inbox and Notify, and Stop. A message is decided once, when analysed (`mail_messages.level`), as an event is when it arrives; `mail.reanalyse` decides again, silently. Their runs aren't in the run log, `rules.check` says nothing for them, and Re-check Inbox doesn't touch mail.
- **Inbox**: item `mail:<threadId>`, group `mail`, from the thread's latest message a rule sent there. The user's reply always clears it (no per-rule switch yet); a later message a rule sends brings it back. The default rule (_Mail that asks me something_: action required is yes → Inbox) is added when an account is first connected and no message rule exists.
- **Links**: tiers 2 and 3 are stored as state `suggested`; only `auto` and `confirmed` links keep a thread listed or a stub. Components, labels and versions are referenced and linked by name.
- **Open action** ends at a later message saying it's settled (`saysSettled`, lexicon `SETTLED`: _never mind_, _all sorted_, _it's done_…).

## As built: MailFacts for MCP and the Assistant

- **One way in**: `data/mail-facts.ts` is the only code that turns stored mail into what a model reads, two queries: `mailThreadFacts { since?, issue?, actionRequired?, limit? }` (thread id, last date, linked issue and epic keys, `auto` or `confirmed`; whether it still asks, the open action unanswered; due; the latest analysed message's `MailFacts`, newest first, at most 50) and `mailMessageFacts { threadId }` (each analysed message's date and `MailFacts`, oldest first). The sender's domain is the only part of an address that leaves.
- **ModelQueries** (`data/model-queries.ts`): the registry the MCP tools and the Assistant get instead of `Queries`. It leaves out the mail queries with words (`mailThreads`, `mailThread`, `mailIntakePreview`, `issueMailThreads`), empties a mail Inbox item's subject and evidence and drops its sender (and Cleared today's line for it), and leaves out notifications of message rules (and those of a deleted rule that name no issue). `.oxlintrc.json` refuses `db/mail` and `data/mail-queries` in `src/main/mcp/` and `src/main/assistant/`.
- **MCP**: `list_mail_threads` and `get_mail_facts` behind `mcpMailFacts` (Settings › MCP & integrations › Share mail facts), as `mcpAllowJql` gates `jql_search`. A general Assistant chat gets them too while it's on.
- **The Assistant**: context chip `mail` (new chats have it; older ones don't, it can be added): the issue's linked threads' facts in the prompt (`## Mail linked to this issue`, the newest 10), and a line in the Context panel.
- Keywords are words of the mail, as the plan allows; `MailFacts` also carries the analyzer's version and each reference's score.

## As built: proposals

- **Propose…** is an action of message rules only (`{ do: 'propose', kind, … }`, kinds `createIssue` with optional `project`, `issueType` by name and `epic`; `comment`; `link`; `move` with `to`; `setField` with `field` and `value`). `decideMessage` returns each matching rule's Propose; `features/mail-analysis.ts` hands them to `mail/proposals.ts` unless the read is quiet (the first connect, `mail.reanalyse`). Message rules have no dry run, so nothing else ever proposes.
- **Stored** with the Jira asks: `rule_asks` row `ask:<ruleId>:mail:<messageId>[:<index>]` (once per rule action and message, whatever happens to it later), `issue_key` the issue it changes (Create issue: its draft; Link: the suggestion's key, or empty for a component), the action's JSON carrying `propose { threadId, messageId, subject, title?, text?, target? }` (`AskProposal`, db/rules.ts). Inbox shows it in Asks first (`InboxAsk.proposal`), the item's text from `proposalText` ("Comment on PAY-12 from “Rollout”").
- **What's proposed**: Comment, Move and Set field need the message's tier 1 key or the thread's auto or confirmed issue link (else skipped); Link takes the thread's first suggested link; Create issue takes the rule's project, else the linked issue's project (or its key's), the rule's epic, else a tier 1 epic or the linked issue's epic, and the rule's type by name, else Task or the project's first (`defaultIssueType`, now in shared/new-issue.ts). It's made at once as a draft (`D-…`) linked to the thread (`mailIssueDraft`), so a link to a draft follows it to its Jira key (`renameIssueLinks`, from the outbox's rename).
- **Text** (`mailProposalText`, shared/mail.ts): the thread's subject (already without `Re:`, `Fwd:` and tags), the message's main ideas as `> ` quotes, then `From: Ana Lee · Wed, 28 Oct 2026`. By hand, the thread's gist and newest sender (`threadProposalText`).
- **Deciding** (`mailProposalApprove { id, key }`, `mailProposalDismiss { id, key }`, data/mail-mutations.ts): Approve wraps the mutation the user would run (`issueDraftPublish`, `issueCommentAdd`, `mailLinkConfirm`, `issueTransition` with the status found by id or name, `issueSetField` for summary, description, labels, due date and story points), resolving the ask in the same step; undo reverts it and the ask waits again (`reopenAsk`). Publishing isn't undoable, as anywhere. Dismiss resolves it; a Create issue's draft is discarded and unlinked with it, undo bringing both back. Edit opens the draft, the linked issue's comment box with the text (`prefillComment`, `useCommentPrefill`), the thread, the status menu or the issue. An ask also clears itself as the Jira asks do (`resolveAsks`): its draft no longer stored (published or discarded elsewhere), its issue in the status, the user's comment after it.
- **By hand** (window commands on the Mail page's open thread, its row menu and ⌘K's `mailThread`): `mail.createIssue` ⌥I (a draft as above, `mailIssueDraft`, opened; with no project known, the New issue form), `mail.comment` ⌥C (the linked issue's comment box, prefilled), `mail.link` ⌥R (the `#` menu's issues; `mailLinkAdd`, confirmed, tier 1), `mail.markDone` ⌥D (`mailMarkDone`: the `mail:<threadId>` item's state cleared through the thread's newest message, which ends its open action too). ⌥D and ⌥C share their keys with Inbox's (`SHARED_KEYS`). Approve, Edit and Dismiss are buttons, as an MCP request's are, not commands.
- **Why is this here?**: the reason bar (`IssueReasonPresenter`'s `quotes`) quotes `InboxMail.evidence` on a mail item in Inbox (with Open Thread and Done) and atop the thread's panel (with Done), which also lists the thread's proposals with Approve, Edit and Dismiss.
- **Rules editor**: Propose's popover picks the kind and its inputs (project, type and epic as text, the status picker for Move, field and value); `signal` fields pick from `SIGNAL_VALUES`, Linked issue uses the `#` issue menu, Mentions hints what it takes; Due already had `within` N working days and `overdue`.
- Not yet: a Set field on other fields (Approve says so; Edit opens the issue), pickers for Create issue's project, type and epic, a notification of its own when a proposal arrives (the rule's Notify says it), and the Assistant improving a proposal's text.

## As built: Gmail

- **The seam**: `MailSource` (mail/core.ts: start, stop, syncNow, retryNow, rulesChanged, serverFolders) is what features/mail.ts drives; `MailCore` holds the provider-neutral part (an envelope into its thread, Sent replies kept for tracked threads, intake, `redecide` when rules change, the analyzer's hooks). `GmailSync` (mail/gmail/) is the one; Microsoft Graph would be another `MailSource`. The IMAP client built first is removed (with `imapflow`); what an IMAP build left on a machine (its account row, app password, settings) is still replaced or deleted.
- **Build settings** (vite.main.config.mts `define`, from the environment or a gitignored `.env.local` at build time; empty by default): `RELAY_GOOGLE_CLIENT_ID`, `RELAY_GOOGLE_CLIENT_SECRET` (the Desktop client's, not confidential), `RELAY_GOOGLE_DOMAIN` (optional: refuse other domains). Read in mail/gmail/oauth.ts (`BUILD_CLIENT`, `BUILD_DOMAIN`). There is no override in Settings: a build signs in with its own client only.
- **Sign-in** (`mail.signIn { backfillDays? }`, palette; `mail.cancelSignIn`): jira/callback-server.ts reused on `127.0.0.1:0` (any free port, `redirectUri` saying which), PKCE S256, `state`, `access_type=offline`, `prompt=consent`, `login_hint` signing in again, `hd` as a hint. Refused: no refresh token, a grant without `gmail.readonly` or with more, an address outside the build's domain (revoked at once). The refresh token only in the keychain (`mail.refreshToken`); the access token only in memory (oauth/token-session.ts, which Jira's OAuth session now shares). A refused refresh (`invalid_grant`) or a changed client: `mail.status.signInAgain`, error _Sign in to Gmail again_, polling stops, nothing stored is lost. `mail.disconnect` revokes at `oauth2.googleapis.com/revoke`, then forgets as before (offline, it still forgets). An IMAP build's account isn't read; the next sign-in replaces it.
- **Preference `mail`**: `{ provider: 'gmail', account, labels, backfillDays }`; `normalizeMailSettings` keeps an IMAP build's folders as labels. Commands: `mail.setFolders` (labels by name), `mail.setBackfillDays`, `mail.listFolders` (Inbox, Starred, Important and the user's labels; Sent is always read for replies). `mail.connect` is gone.
- **Store `mail.status`** adds `client` (`build` / `none`), `signingIn` and `signInAgain`; `connected` is Google answering the last read.
- **Storage** (0035_mail_gmail.sql): `mail_accounts.provider` and `history_id`; `mail_folders.label_id` (the folder's `path` is the label's name, `INBOX` for system labels: what intake rules' Folder, now labelled _Label_, compares); `mail_messages.provider_id` (Gmail's id; the row id is `<account>:<gmail id>`, `uid_validity` is `gmail` and `uid` a number the folder hands out, `nextUid`). A message under several watched labels is stored once, under the first in the settings' order; moved when that label goes and another stays (`relocate`).
- **Reading**: the first read, a lost history (404) or a change of watched labels lists each watched label (`messages.list`, `after:` the days back or the oldest message kept) and SENT, takes the profile's `historyId` first, stores what's new (`format=metadata`, headers through postal-mime), brings back or moves what's known, removes what's no longer listed. Then `history.list` from the stored id (messageAdded, messageDeleted, labelAdded, labelRemoved, every page; `historyChanges` gives each message's labels after the last record, a `format=minimal` asked only when no record says). A Sent message is fetched only when its Gmail thread is a tracked one. Up to 5 messages fetched at once.
- **Bodies** with `format=full`, not `raw`: Gmail sends text parts' content and an attachment only as an id, so no attachment is ever downloaded; the parts go through body.ts as IMAP's did (plain first, HTML only without it through html-text, postal-mime decoding charsets, `PART_MAX_BYTES`). A body gone at Gmail (404) removes the message.
- **Polling** (mail/poll.ts `Poller`): at once on start and sign-in, every 2 minutes while a Relay window has focus, every 5 while none has (re-timed on `browser-window-focus` / `blur`, at once when the last read is 2 minutes old), on `powerMonitor` resume, back online and `mail.sync` (⇧⌘M). A failure waits Google's `Retry-After` or 30 s → 5 min; inside one call, 429 / `rateLimitExceeded` and 5xx wait and retry up to 4 times (at most 30 s each), a 401 refreshes the token once. No push.
- **Pacing** (mail/gmail/api.ts): calls spend from a budget of 6,000 quota units a minute (Gmail allows a user 15,000; a message read or a list costs 5, history 2, profile and labels 1), at least 30 ms apart, at most 5 at once; a call over the budget waits for the minute to free it. A rate limit anyway pauses every call for a minute (or as long as Google asks): the read stops at once and the poll comes back after it, so nothing spends quota inside that minute. A full read stores envelopes 50 at a time, so one cut short keeps what it fetched and the next goes on from there. Each call (its units and the minute's spending), each wait for the budget, each pause and each read's phases log to the Logs page (scopes `mail.gmail`, `mail.sync`) in development builds.
