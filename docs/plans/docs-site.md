# Docs site

Status: Building. Phases 1 and 2 are built; the remaining guides, the Plugin guide and publishing are next.

A Docusaurus site with two sections: the **Guide**, for people using Relay (how to do things, with screenshots, and what's possible), and the **Plugin guide**, for people extending it (the ideas a plugin builds on, how to write rules, pages, views and logic, and the reference of what a plugin can call). Screenshots and reference pages come from the app itself, so they stay true as it changes.

## Why

The docs in `docs/` are written for whoever changes the code (and for agents): exact, dense, linked to files. Nobody learns to use Relay from them, and nothing shows what it looks like. A plugin author needs something else again: what they can build on and how, with the commands, queries, stores and topics they can use as a reference. All of it drifts unless it's generated from, or checked against, the code.

## Decisions

- **One site, two sections** (`website/`, its own `package.json`, so the app's dependencies stay as they are): Docusaurus 3 with two docs instances, `guide` (route `/`) and `plugins` (route `/plugins`), each with its own sidebar. No blog. Search is the local plugin (`@easyops-cn/docusaurus-search-local`): no outside search service sees what people look for.
- **The Plugin guide is written for plugin authors, not copied from `docs/`.** `docs/*.md` stay the internal docs (CLAUDE.md, agents and reviews read them) and aren't published: they name files and internals a plugin mustn't depend on, and the source is private. The Plugin guide takes their ideas and says them for someone outside:
  - Concepts: headless first (everything runs without a window), commands by name, queries and mutations with undo and the outbox, stores, topics and change broadcasts, offline first, rules and the engine's dry run.
  - How-tos, each a working example plugin run in the demo: a rule, a page, a view of issues, a command with a palette entry and shortcut, reading data, reacting to changes.
  - The reference (generated, below) and the plugin manifest and permissions.
    It's written alongside the plugin system (docs/plans/plugins.md), since its API is that system's API.
- **Reference pages are generated, never typed** (`website/scripts/reference.ts`, run before every build, written to `website/guide/reference/` and committed, so a change in the app shows as a change in its docs):
  - Guide: keyboard shortcuts (`KEYMAP`, `keymap.ts`, per platform), the command palette's commands (`COMMANDS`: title, palette entry, shortcut), every setting (`SETTINGS`, `SETTINGS_NAV`: section, label, help), rule conditions and actions (`src/shared/rules/`), MCP tools and their modes (`src/main/mcp/tools/`).
  - Plugin guide: what a plugin may use, marked so in the code (a `@plugin` doc tag or the plugin API's own exports): commands (id, host main/window, params and result types, doc comment), queries and mutations (params, result, `dependsOn` topics), stores, topics. Read with ts-morph from the declarations and their doc comments, so a type change shows in the docs the same day, and an internal one never does.
- **Screenshots come from guide scripts, not by hand** (`e2e/guides/*.guide.ts`, a Playwright project of its own, not part of `npx playwright test`):
  - The real app in demo mode (`RELAY_DEMO`) with the fake Jira (`RELAY_DEMO_JIRA`), so online states (sending, refused, synced) can be shown, and nothing real is reached (`e2e/privacy.spec.ts`).
  - A script drives the app as a user would (commands by id through the bridge, keys, clicks by `data-testid`) and calls `shot(page, 'inbox/approve-ask')`. One window size, a fixed clock and seeded data, reduced motion, no caret, so images change only when the app does.
  - Each shot is taken in the light and the dark theme and shown with `ThemedImage`; `website/static/shots/<page>/<name>.{light,dark}.png`. A shot can crop to an element (`shot(locator, …)`), for the small images inside a step.
  - Short clips (a drag, the palette) as Playwright videos turned into WebP or MP4 later, only where a still can't show it.
  - The demo-guide branch's in-app driver and Timesheet tour show the steps worth capturing; its approach (a script runner inside the shipped main process, ffmpeg spawned from the app) isn't carried over: an env-triggered runner in main is a way in.
- **The Assistant in screenshots** needs a model: a fake OpenAI-compatible server on loopback (`e2e/fake-model/`, like the fake Jira), with scripted answers per guide. Demo mode's Assistant worker already reaches loopback only.
- **Time tracking without timers leads** (decided 2026-11-02): it's Relay's selling point, so the front page opens with it and it's the Guide's first section, open in the sidebar (`guide/time-tracking/`): how it works, signals and the Activity page, drafts and why each is there, reviewing and accepting, setting it up, the Timesheet. Its shots come from `e2e/guides/drafts.guide.ts`, and `e2e/flows/worklog-drafts.spec.ts` keeps the flow working.
- **Guide pages** are written by hand (MDX), one per thing a user does, each with its shots and links to the generated reference: getting started (install, sign in, setup), Inbox and rules, My work and the issue page, Timesheet and Activity, epics, projects and Triage, the Assistant and recipes, Open in… and the MCP server, offline and sync, privacy and security, keyboard and the palette. "What's possible" is a cookbook: rules, recipes and MCP prompts people can copy, each tested (a rule example is parsed by the rule normaliser at build time; an MCP example runs against the demo).
- **Docs follow the code** (next step, with ts-morph): a script maps what changed since the last release (files, exported names, commands, settings, shortcuts) to the pages that mention them (a page's links to source files, identifiers in code spans, generated pages' inputs) and lists the pages to review; screenshot scripts whose pages changed are re-run and their images diffed. It runs on a PR and before publishing, reporting, not failing, at first.

- **Public, both sections** (decided 2026-11-02): published on this repository's GitHub Pages (`nicu/relay`; `nicu/relay-releases` until 1.1.0, docs/updates.md), next to the releases and issues. The build fails if the site holds a secret or a private address (the auth broker's secrets, tokens, keys, `.env` values, internal hosts, source paths), checked like `e2e/privacy.spec.ts` checks the app.
- **Screenshots show macOS** (decided 2026-11-02): one image set, a Mac window, made on any computer. The demo draws the Mac's frame itself (`RELAY_DEMO_FRAME=macos`, the Developer menu's Window Frame preview from the start), so the traffic lights and ⌘ keys are in the shot; the app's own fonts (Geist) look the same everywhere. What a page can't show (the system's window shadow) isn't in any shot.
- **Your computer makes the committed screenshots** (decided 2026-11-03, replacing a CI workflow): when enough changes justify a docs update, `npm run docs:refresh` then `npm run docs:deploy`, from one computer, since text antialiasing differs between systems. Nothing runs on GitHub.

## Phases

1. The site: `website/`, both sections, local search, the Guide's generated reference pages, the secrets check. No screenshots yet. **Built** (`npm run docs` to preview, `npm run docs:build` to build and check): the Guide has an overview, Getting started, Inbox and rules, Offline and sync, Privacy and security, and three generated pages (keyboard shortcuts, search operators, settings); the Plugin guide has its overview and Concepts.
2. The screenshot pipeline: `e2e/guides/`, `shot()`, both themes, three guide pages to prove it (getting started, Inbox and rules, Timesheet). **Built** (docs/testing.md › The Guide's screenshots): five scripts take twelve shots (Getting started, Go to issue, Inbox and rules, Timesheet, Offline and sync), shown with `<Shot>`, made on any computer with the Mac's frame, at a fixed moment so the same app makes the same images byte for byte. `npm run docs:refresh` makes it all again and reports what changed against the last commit (screenshots with pixel diffs, reference pages); the reference pages are committed for that.
3. The fake model, the Assistant guides, and the remaining guide pages; the cookbook.
4. The Plugin guide, with the plugin system: concepts, example plugins as how-tos, the generated reference.
5. Docs follow the code: ts-morph change mapping (which pages a code change touches) and the report on PRs. Screenshot re-runs and image diffs are built (`npm run docs:refresh`).
6. Publishing: build and deploy to the repository's Pages with each release.

## Out of scope

Versioned docs (the site documents the latest release), translations, and an API reference of every exported function, and Relay's internals: the Plugin guide documents what a plugin may use.
