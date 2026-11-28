// Automation (Rules, Playbooks, Skills: one page, three views). Each list's
// commands are one set that takes its `kind`, the shown view's when left
// out (a key, a menu on its page); a row in ⌘K names its kind. The window's
// handler for each kind takes the call; one naming no kind it has does
// nothing, so the door refuses a kind that isn't one.

import { z } from 'zod';
import { command, oneOf } from '../../operations';
import type { AutomationKind } from '../../commands';

const AUTOMATION_KINDS: Record<AutomationKind, true> = {
  rule: true,
  skill: true,
  playbook: true,
};
const kind = oneOf(AUTOMATION_KINDS);
/** An Automation list command's target (`AutomationTarget`): its kind, else the shown view's. */
const target = z.object({ kind: kind.optional() }).optional();

export const AUTOMATION_COMMANDS = {
  /** A new one, opened in the editor. */
  'automation.new': command({
    keys: 'Mod+N',
    host: 'window',
    title: 'New',
    palette: {
      keywords: 'automation',
      entries: [
        { title: 'New rule', params: { kind: 'rule' }, section: 'rules' },
        {
          title: 'New playbook',
          params: { kind: 'playbook' },
          section: 'playbooks',
        },
        { title: 'New skill', params: { kind: 'skill' }, section: 'skills' },
      ],
    },
    input: target,
  }),
  /** Opens its view with this one in the editor. */
  'automation.edit': command({
    host: 'window',
    title: 'Edit',
    input: z.object({ kind, id: z.string() }),
  }),
  /** The open one, copied (⌘D). */
  'automation.duplicate': command({
    keys: 'Mod+D',
    host: 'window',
    title: 'Duplicate',
    palette: {
      single: true,
      keywords: 'copy',
      entries: [
        {
          title: 'Duplicate rule',
          params: { kind: 'rule' },
          appliesTo: 'rule',
        },
        {
          title: 'Duplicate playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Duplicate skill',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
    input: target,
  }),
  /** The open (or selected) ones go, an undo step (⌘⌫). */
  'automation.delete': command({
    keys: 'Mod+Backspace',
    host: 'window',
    title: 'Delete',
    palette: {
      keywords: 'remove',
      entries: [
        { title: 'Delete rule', params: { kind: 'rule' }, appliesTo: 'rule' },
        {
          title: 'Delete playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Delete skill',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
    input: target,
  }),
  /** Saves the open one's edits (⌘S). */
  'automation.save': command({
    // The Rules page: handled by the rules page while it is open.
    keys: 'Mod+S',
    host: 'window',
    title: 'Save',
    palette: {
      single: true,
      entries: [
        { title: 'Save rule', params: { kind: 'rule' }, appliesTo: 'rule' },
        {
          title: 'Save playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        { title: 'Save skill', params: { kind: 'skill' }, appliesTo: 'skill' },
      ],
    },
    input: target,
  }),
  /** Drops the open one's unsaved edits. */
  'automation.restore': command({
    host: 'window',
    title: 'Restore saved',
    palette: {
      single: true,
      keywords: 'revert discard undo',
      entries: [
        {
          title: 'Restore saved rule',
          params: { kind: 'rule' },
          appliesTo: 'rule',
        },
        {
          title: 'Restore saved playbook',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Restore saved skill',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
    input: target,
  }),
  /** Exports the open one to a file. */
  'automation.exportSelected': command({
    host: 'window',
    title: 'Export…',
    palette: {
      single: true,
      keywords: 'save file json',
      entries: [
        {
          title: 'Export this rule…',
          params: { kind: 'rule' },
          appliesTo: 'rule',
        },
        {
          title: 'Export this playbook…',
          params: { kind: 'playbook' },
          appliesTo: 'playbook',
        },
        {
          title: 'Export this skill…',
          params: { kind: 'skill' },
          appliesTo: 'skill',
        },
      ],
    },
    input: target,
  }),
  /** The import flow: a file picker, then the checklist. */
  'automation.import': command({
    host: 'window',
    title: 'Import…',
    palette: {
      keywords: 'load file json',
      entries: [
        { title: 'Import rules…', params: { kind: 'rule' }, section: 'rules' },
        {
          title: 'Import playbooks…',
          params: { kind: 'playbook' },
          section: 'playbooks',
        },
        {
          title: 'Import skills…',
          params: { kind: 'skill' },
          section: 'skills',
        },
      ],
    },
    input: target,
  }),
};
