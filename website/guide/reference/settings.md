---
title: "Settings"
description: "Every setting in Relay, section by section, as the Settings window shows them."
sidebar_position: 3
---

This page is made from Relay itself, so it always matches the version it documents. Open Settings with ⌘, (Ctrl+, on Windows and Linux), or find any of these in ⌘K by its name.

## App

### General

How Relay starts and behaves on your computer.

**Startup**

- **Open at login**: Start in the background when you log in.
- **Open to**: The screen you see first.
- **Dock badge**: What the number on the app icon counts.

**Updates**

- **Check for updates automatically**: At startup and every few hours, from GitHub. Nothing downloads until you ask.
- **Version**

### Appearance

Theme, the window’s frame and what the sidebar shows.

**Theme**

- **Theme**
- **Colour**: Selection, primary buttons and highlights, as picked: light colours take dark text.
- **Dark background**: Dark’s deepest tone, from pure black up: sidebars, pages and cards step lighter from it.
- **Light background**: Light’s page, from white down: the sidebar and panels step darker from it.
- **Contrast**: How far sidebars, pages, cards and lines stand from the background, and quieter text with them.
- **Side panel tone**: The side panel beside the page: a step darker, the same, or a step lighter.
- **Clay**: Soft raised surfaces and sunken fields instead of lines, rounder corners and pills.

**Window frame**

- **Custom window frame**: The title row, sidebar and status bar in colours of their own; their text and icons follow.
- **Frame background**
- **Frame accent**: The selected row and the shown tab in the frame.
- **Frame contrast**
- **Frame opacity**: Below full, the title row, sidebar and status bar turn to tinted frosted glass over what’s behind the window.
- **Glass page**: The page and the side panel turn to glass too, by the frame’s opacity; off, only the frame does.
- **Title bar**: Relay’s own row holds the tabs and the window buttons; the system’s frame adds its title bar above it. Applies to new windows.

**Interface**

- **Font size**
- **Show projects and epics in the sidebar**

### Keyboard

Relay’s shortcut over any app, and every shortcut inside it: click one to record a new one.

**Anywhere**

- **Search from anywhere**: Brings Relay to the front with its command menu open, from any app, while Relay runs.

**In Relay**

- **Shortcuts**

### Notifications

When the app is allowed to interrupt you. What counts as worth it is decided by your rules.

**Desktop**

- **Notify for**: Inbox items: whatever reaches Inbox, and rules with a Notify action.
- **Sound**
- **Quiet hours**: Notifications wait, then arrive as one summary.
- **Morning digest**: One summary instead of overnight pings.

## Work

### Schedule

Your working time: the Timesheet’s target, the rules’ working day and when you’re away.

**Week**

- **Week starts on**: Used by the Timesheet and worklog totals.
- **Time format**

**Working time**

- **Working days**: The days of the week you work.
- **Working hours**: Gaps outside these hours are never suggested.
- **Break**: Taken within working hours; the rest is a working day, the Timesheet’s target and the rules’ working day.

**Days off**

- **Days off**: Holidays and leave: not working days.
- **Calendar feed**: Your calendar’s private iCal address (Google: Secret address in iCal format; Outlook: a published calendar’s ICS link). Days it shows you out of office are days off; read hourly and when you Refresh.

### Timesheet

How timesheet drafts share out a day from your activity.

**Drafts**

- **Worklog steps**: Time logged or changed here rounds up to a whole step, never past the working day; so do timesheet drafts. Worklogs already in Jira keep theirs.
- **Auto-fit drafts**: Moving or resizing a draft shares what’s left of its day among the drafts you haven’t changed. Drafts you changed stay as they are, even when you generate again.
- **Never draft time for**: Projects or issues, comma-separated: SUPPORT is every SUPPORT issue, PAY-12 just that one.
- **Ignore changes to**: Fields, comma-separated, whose changes are no signal.

## Connections

### Jira

Your Atlassian connection and how often Jira is checked.

**Account**

- **Account**

**Sync**

- **Sync every**: How long Jira data stays cached. Pages, menus and searches ask Jira only for what’s older, and a failed read waits as long; Refresh reads it now. Notifications can come this late.
- **Sync when the computer wakes**

### Repositories

Your local clones, for this account. Relay reads them and never changes them.

**Linked**

- **Repositories**: Activity and timesheet drafts read your commits in them; the Assistant reads their code (with several, a chat about an issue reads the ones whose branches or commits name it, or asks which).
- **Assistant reads their code**: Answers and drafts may read branches, commits and files linked to the issue. Off, a new chat starts without its Code chip.
- **Your commit emails**: Comma-separated. Your commits are the ones by these or by the repository’s git user.email; git’s config stays as it is.
- **Branch name**: What “Copy branch name” makes from an issue: its title in lower case with dashes.

### AI model

The model Relay’s Assistant runs on. It is optional: everything else works without it.

**Model**

- **Provider**: Claude or OpenAI (GPT, Codex) with your API key, any server with an OpenAI-compatible API, on this computer or remote, or Claude Code or Codex signed in on this computer. Off turns the Assistant off.
- **Endpoint**: The server’s OpenAI-compatible base URL, usually ending in /v1.
- **API key**
- **Model**
- **What leaves this computer**

### Access

Everything that can read or change your data through Relay: its Assistant and apps using its MCP server. Plugins have theirs in Plugins.

**Local MCP server**

- **Local MCP server**: Lets AI apps on this computer (Claude Code, Claude Desktop, Codex and ChatGPT, Cursor) use Relay, each as far as its row below allows.
- **Port**: Local only (127.0.0.1).

**Who can act on your data**

- **Access**: Off: it can’t use Relay. Read: it reads, and makes drafts and proposals that wait for you. Read & write: it may also change issues, Inbox, rules and pages. ChatGPT’s chats can’t reach a server on this computer; its desktop app uses Relay through Codex.
- **Ask before changes**: Changes to Jira, rules and skills, and actions on web pages wait for your OK in the review dialog, from the Assistant and every app alike. Drafts never ask: they wait for you anyway.
- **Allow Jira searches**: Lets them run JQL on Jira with your account, beyond the issues stored here.
- **Tools**: What they may call, the Assistant included. A tool ticked off is offered to none of them.

**Open in**

- **Default app**: Where Open in…’s shortcut and the issue header’s button start a chat.
- **Claude Code opens in**: Claude Desktop’s Code tab, a terminal running the claude command, or Relay: the claude command runs unseen and answers in Relay’s chat.

### Plugins

Plugins add commands and buttons to Relay. Ones you add are off until you turn them on here.

**Installed**

- **Plugins**: Off: it can’t use Relay. Read: it reads, and makes drafts that wait for you. Read & write: it may also change issues.
- **Plugins folder**: Copy a plugin’s folder (its plugin.json and index.js) into it to add it; delete it there to remove it.
- **Refresh**: After adding, changing or deleting a plugin in the folder: Relay reads it again, and changed plugins start again with their new code.

## Data

### Data & privacy

Everything is stored on this computer.

**Storage**

- **Local database**
- **Keep history for**: Done issues, activity, rule runs and unviewed images. Inbox items stay until you clear them.
- **Attachment cache**: Keeps images and videos you view for offline viewing, up to the limit; the least recently viewed go first. Other files open in Jira.
- **Clear data**: Pick what to clear: copies of Jira data download again; your own data is gone.

**Reset**

- **Reset all settings**: Keeps your Jira connection and rules.
- **Sign out and remove all data**

### About

Relay

****

- **Release notes**: What changed in this version.
- **Logs**: For bug reports.
- **Report an issue**: A bug or an idea, on GitHub.
- **Licenses**: The open-source software Relay is built with.
