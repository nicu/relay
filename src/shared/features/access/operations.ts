// Settings › Access: the MCP server's clients (docs/mcp-server.md) and the
// plugins (docs/plugins.md), each with what it may do.

import { z } from 'zod';
import { command, noInput, oneOf, typed } from '../../operations';
import type { AccessLevel } from '../../access';
import type { McpClientKind } from '../../mcp';
import type { PluginOrigin } from '../../plugins/api';
import type { FollowUp } from '../../commands';

const CLIENT_KINDS: Record<McpClientKind, true> = {
  'claude-code': true,
  'claude-desktop': true,
  codex: true,
  cursor: true,
  other: true,
};
const LEVELS: Record<AccessLevel, true> = {
  off: true,
  read: true,
  'read-write': true,
};
const ORIGINS: Record<PluginOrigin, true> = {
  window: true,
  palette: true,
  shortcut: true,
  tool: true,
  automation: true,
};
const id = z.string();

export const ACCESS_COMMANDS = {
  // MCP server (docs/mcp-server.md): clients are managed in Settings.
  /** Adds a client and copies its config; returns its id. */
  'mcp.addClient': command({
    host: 'main',
    title: 'Add MCP client',
    // A kind it doesn't know was labelled Other, as `other` is.
    input: z.object({ kind: oneOf(CLIENT_KINDS).catch('other') }),
    output: typed<string>(),
  }),
  'mcp.renameClient': command({
    host: 'main',
    title: 'Rename MCP client',
    // Trimmed and cut to length by the handler; empty: unchanged.
    input: z.object({ id, label: z.string() }),
  }),
  /** Copies the client's config snippet, token included. */
  'mcp.copyConfig': command({
    host: 'main',
    title: 'Copy MCP config',
    input: z.object({ id }),
  }),
  /**
   * Copies the token on an explicit click, cleared from the clipboard after
   * a minute; it never reaches a window.
   */
  'mcp.revealToken': command({
    host: 'main',
    title: 'Copy MCP token',
    input: z.object({ id }),
  }),
  /** A new token; the old one stops working. */
  'mcp.regenerateToken': command({
    host: 'main',
    title: 'Regenerate MCP token',
    input: z.object({ id }),
  }),
  'mcp.removeClient': command({
    host: 'main',
    title: 'Remove MCP client',
    input: z.object({ id }),
  }),

  // Plugins (docs/plugins.md)
  /**
   * Runs a plugin's command (`<plugin>.<name>`, `pluginCommandId`) with a
   * slot's `context` when a contribution ran it, else its `params`; its
   * result. Refused while the plugin is off.
   */
  'plugins.run': command({
    host: 'main',
    title: 'Run plugin command',
    input: z.object({
      command: z.string(),
      // The plugin's own to check.
      params: z.unknown().optional(),
      context: z.unknown().optional(),
      /** Where it was run from (a click is the window's, ⌘K the palette's, MCP or the Assistant a tool). */
      // One it doesn't know: from the window, else automation.
      origin: oneOf(ORIGINS).optional().catch(undefined),
      /**
       * Main's own: the run that opened the Move dialog, going on once the
       * move is made, the user's approval of it kept (one per run). One it
       * didn't hand out is ignored.
       */
      resume: z.string().optional(),
    }),
    output: typed<unknown>(),
  }),
  /** What a plugin may do (Settings › Access): never more than it asks for. */
  'plugins.setAccess': command({
    host: 'main',
    title: 'Set plugin access',
    // One it doesn't know was dropped when stored: off, as no choice is.
    input: z.object({ plugin: z.string(), access: oneOf(LEVELS).catch('off') }),
  }),
  /**
   * Settings › Plugins › Open folder: the folder installed plugins are
   * copied into (made when missing), in the file manager (docs/plugins.md ›
   * Installed plugins). Refresh picks up what changed there.
   */
  'plugins.openFolder': command({
    host: 'main',
    title: 'Open plugins folder',
    palette: { section: 'app', keywords: 'install add extension import' },
    /** With a plugin: its own folder there, where its files go (a template). */
    input: z.object({ plugin: z.string().optional() }).optional(),
  }),
  /**
   * Reads the plugins folder again: plugins copied in, changed or deleted
   * there count from now; their processes start again with their new code.
   * Answers the names of those it found.
   */
  'plugins.refresh': command({
    host: 'main',
    title: 'Refresh plugins',
    palette: { section: 'app', keywords: 'reload plugins folder' },
    input: noInput,
    output: typed<{ plugins: string[] }>(),
  }),
  /**
   * A plugin's settings dialog (docs/plugins.md › Settings), drawn from its
   * manifest's `settings`. `then`: what runs once they're saved (the
   * command that asked for them first).
   */
  'plugins.settings': command({
    host: 'window',
    title: 'Plugin settings…',
    input: z.object({
      plugin: z.string(),
      then: typed<FollowUp>().optional(),
    }),
  }),
  /** Keeps a plugin's settings: only its manifest's fields, each as its kind takes. */
  'plugins.saveSettings': command({
    host: 'main',
    title: 'Save plugin settings',
    input: z.object({
      plugin: z.string(),
      values: z.record(z.string(), z.unknown()),
    }),
  }),
  /**
   * A `choice` setting's previews (its dialog's Preview): each choice the
   * plugin draws, as a picture of its page with sample data (a PNG, as a
   * data: URL), in the choices' order. Drawn once and kept until the page
   * changes.
   */
  'plugins.previews': command({
    host: 'main',
    title: 'Preview plugin setting choices',
    input: z.object({ plugin: z.string(), key: z.string() }),
    output: typed<{ previews: { choice: string; image: string }[] }>(),
  }),
  /**
   * A PDF a plugin made from a click (Invoice's invoice and work report), in
   * Relay's viewer: each page as a picture (docs/plugins.md › Files), with
   * Save as…, Show in Finder and Open in Preview. The file is named, never
   * its path: the plugin's exports folder holds it.
   */
  'plugins.showExport': command({
    host: 'window',
    title: 'Show exported file',
    input: z.object({
      plugin: z.string(),
      name: z.string(),
      /** "Invoice": who made it. */
      title: z.string(),
      /** Each page's picture, a PNG as a data: URL. */
      pages: z.array(z.string()),
    }),
  }),
  /** A plugin's exported file, copied where the user picks (the save dialog). */
  'plugins.saveExport': command({
    host: 'main',
    title: 'Save exported file as…',
    input: z.object({ plugin: z.string(), name: z.string() }),
    output: typed<{ saved: string } | { cancelled: true }>(),
  }),
  /** A plugin's exported file, shown in its folder (Finder, Explorer). */
  'plugins.revealExport': command({
    host: 'main',
    title: 'Show exported file in folder',
    input: z.object({ plugin: z.string(), name: z.string() }),
  }),
  /** A plugin's exported file, opened in the system's app for it (Preview). */
  'plugins.openExport': command({
    host: 'main',
    title: 'Open exported file in default app',
    input: z.object({ plugin: z.string(), name: z.string() }),
  }),
  /** Lets a plugin whose process crashed or hung run again. */
  'plugins.restart': command({
    host: 'main',
    title: 'Restart plugin',
    input: z.object({ plugin: z.string() }),
  }),
};
