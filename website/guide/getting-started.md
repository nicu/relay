---
title: Getting started
description: Install Relay, connect it to Jira and pick the projects it follows.
sidebar_position: 2
---

## Install

Download the build for your computer from the [releases page](https://github.com/nicu/relay-releases/releases).

- **macOS**: unzip it and move Relay to Applications. Until Relay is signed with an Apple Developer ID, macOS asks before opening it the first time: open it from Finder with Control-click › Open.
- **Windows**: run the Setup file. Until the installer is signed, Windows may show "Windows protected your PC": choose More info › Run anyway.
- **Linux**: install the package for your distribution.

Relay checks for new versions itself (Settings › General › Updates) and only installs a release signed by its publisher.

## Connect to Jira

The first time Relay opens, it asks you to connect to Jira Cloud. Either:

- **Sign in with your Atlassian account** in the browser, and you come straight back to Relay; or
- **Use an API token** for your site, made on your Atlassian account's security page.

Your sign-in is kept in your computer's keychain, never in Relay's files.

## Set up

Right after connecting, Relay asks only for what it can't work out alone, and every step can be skipped:

- **Projects**: the projects Relay follows, for Triage and the sidebar. It starts with the projects of your own issues.
- **Your commit email**: so Activity finds your commits in linked repositories, when git doesn't say who you are.

Then Relay reads your issues in the background. My work, Inbox and the rest fill in as they arrive; you can start working at once.

## Find your way

- ⌘K runs anything: every command, page and setting is in it.
- ⌘P goes to an issue.
- ⌘1 to ⌘8 show the pages in the sidebar's order.
- ⌘Z undoes the last change, wherever you made it.

The full list is in [Keyboard shortcuts](reference/keyboard-shortcuts.md).
