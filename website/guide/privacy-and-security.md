---
title: Privacy and security
description: Where Relay keeps your data and credentials, what it sends where, and how it protects you from what's in Jira.
sidebar_position: 6
---

## Your data stays on your computer

Relay keeps your issues in a database on your computer and talks to Jira directly: there's no Relay server in between. Your Jira sign-in and any model API keys are kept in your computer's keychain, never in Relay's files.

Settings › Data & privacy shows how much is stored and lets you clear it.

## What Relay sends, and where

- **To Jira**: your reads and your changes, over HTTPS.
- **To your model**: only when you ask the Assistant something, and only to the model you chose (a local one, or Claude or OpenAI with your own key).
- **To GitHub**: a check for new versions, which you can turn off (Settings › General › Updates).

Nothing else leaves your computer.

## Links and content from Jira

Anyone in your Jira site can write a description or a comment, so Relay treats what it shows as untrusted:

- Links open in your browser only when they're web or email links. Anything else (a file on your computer, a script, another app's link) never opens. A plain `http` link, a local address or a look-alike domain asks first and shows where it really goes.
- Images and files are shown only when they're what they say they are, and never run.

## The Assistant and the MCP server

- The Assistant reads an issue and, if you link one, a repository on your computer, read-only. It never reads secret files such as keys and `.env` files, and nothing it writes reaches Jira until you post it.
- The MCP server lets an AI app on your computer use your Jira data through Relay. It's off until you turn it on, only accepts apps on your computer that hold its token, and can't change anything unless you allow it.
- The Assistant asks in its chat before every change it makes. Turning MCP apps' access up (letting them change things, or no longer asking first) always asks you to confirm. See [MCP and access](mcp-and-access.mdx).
- Plugins run in a process of their own with no network, and reach only what you granted. See [Plugins](using-plugins.mdx).
- AI apps act in your browser, through Relay's Chrome extension, only on sites you allowed from a review; they're listed under Settings › Trusted sites, where you can remove them.

## Updates

Relay installs an update only when it's signed with its publisher's key and every file matches what was signed.
