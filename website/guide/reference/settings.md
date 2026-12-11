---
title: 'Settings'
description: 'Every setting in Relay, section by section, as the Settings page shows them.'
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

### Features

Relay starts simple. Turn on more as you need it: nothing is lost when one is off, only hidden.

- **Triage**: A page of new issues waiting for an owner, with suggested epics, assignees and look-alikes.
- **Releases**: A page for each release across your projects: its issues, what’s left and its release notes.
- **Standup and handover**: What you did yesterday and plan today, and a handover before time off, ready to copy.
- **Rules**: Choose what reaches Inbox and what notifies you. While off, Inbox keeps using the default rules.
- **Playbooks**: Steps run on an issue in one go: move it, assign it, start a timer, comment.
- **Assistant**: An AI model that drafts answers, comments and fields from an issue and its code, and opens an issue in AI apps.
- **AI apps**: Let AI apps on this computer, such as Claude, read and change your Jira data through Relay, and act in your browser.
- **Plugins**: Add commands and buttons from plugins, such as Invoice for invoices and work reports.
- **Activity**: A bird’s-eye view of what you did: commits, branches and Jira changes on a calendar, to check what Relay sees.

### Appearance

Theme, the window’s frame and what the sidebar shows.

**Theme**

- **Theme**
- **Colour**: Selection, primary buttons and highlights, as picked: light colours take dark text.
- **Dark background**: Dark’s deepest tone, from pure black up: sidebars, pages and cards step lighter from it.
- **Light background**: Light’s page, from white down: the sidebar and panels step darker from it.
- **Page**: The page as picked: cards and lines step from it, and its text turns light or dark with it.
- **Contrast**: How far sidebars, pages, cards and lines stand from the background, and quieter text with them.
- **Side panel tone**: The side panel beside the page: a step darker, the same, or a step lighter.
- **Clay**: Soft raised surfaces and sunken fields instead of lines, rounder corners and pills.

**Window frame**

- **Frame**: The title row, sidebar and status bar as picked; their text and icons turn light or dark with it.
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

## Automation

### Trusted sites

Websites where AI apps act in your browser without asking, as you allowed once from a review.

- **Websites**: AI apps act in your browser on these sites without asking, as allowed once from the review.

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

**Open in**

- **Default app**: Where Open in…’s shortcut and the issue header’s button start a chat.
- **Claude Code opens in**: Claude Desktop’s Code tab, a terminal running the claude command, or Relay: the claude command runs unseen and answers in Relay’s chat.

### Access

AI apps on this computer that read or change your data through Relay’s MCP server. Relay’s Assistant asks in its chat instead; plugins have theirs in Plugins.

**Who can act on your data**

- **AI apps**: Off: they can’t use Relay. Read: they read, and make drafts and proposals that wait for you. Read & write: they may also change issues, rules and pages. One level for every app below.
- **Ask before changes**: Changes to Jira, rules and skills, and actions on web pages wait for your OK in the review dialog, from every app alike. Drafts never ask: they wait for you anyway.
- **Allow Jira searches**: Lets them run JQL on Jira with your account, beyond the issues stored here.

**Local MCP server**

- **Local MCP server**: Lets AI apps on this computer (Claude Code, Claude Desktop, Codex and ChatGPT, Cursor) use Relay, as far as the level above allows.
- **Port**: Local only (127.0.0.1).
- **Apps**: Each app connects with its own key: Add client gives its setup. ChatGPT’s chats can’t reach a server on this computer; its desktop app uses Relay through Codex.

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
- **Download Jira data again**: Clears the copies of Jira here (issues, comments, images, worklogs, activity) and syncs the last 31 days again. Your Inbox marks, drafts, chats and rules stay.

**Reset**

- **Reset all settings**: Keeps your Jira connection and rules.
- **Sign out and remove all data**

### About

Relay

- **Release notes**: What changed in this version.
- **Logs**: For bug reports.
- **Report an issue**: A bug or an idea, on GitHub.
- **Licenses**: The open-source software Relay is built with.
