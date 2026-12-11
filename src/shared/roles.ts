// How you'll use Relay (docs/modules.md › Roles): a fresh install asks once
// after connecting, and Settings › Features offers it again. Each role turns
// on the feature modules it needs (and, for a contractor, the Invoice
// plugin), only ever on; every role turns on Rules, so anyone can shape
// their Inbox: a role never turns anything off, so several add up
// and a power user can still change any switch.

import { MODULE_IDS, type ModuleId } from './modules';

export type RoleId =
  | 'developer'
  | 'contractor'
  | 'techLead'
  | 'productOwner'
  | 'everything';

export interface RoleDefinition {
  id: RoleId;
  title: string;
  /** What the role does with Relay, in a line. */
  description: string;
  /** The modules it turns on: Rules in every one. */
  modules: readonly ModuleId[];
  /** Plugins it turns on (`plugins.setAccess`), with their access. */
  plugins?: readonly { id: string; access: 'read' | 'read-write' }[];
}

export const ROLES: readonly RoleDefinition[] = [
  {
    id: 'developer',
    title: 'Developer',
    description:
      'Your issues, what needs you in Inbox (your own rules decide), and your hours on the Timesheet.',
    modules: ['rules'],
  },
  {
    id: 'contractor',
    title: 'Contractor',
    description:
      'Bill your hours: invoices and work reports from the Timesheet (the Invoice plugin, which only reads your logged hours).',
    modules: ['rules', 'plugins'],
    plugins: [{ id: 'invoice', access: 'read' }],
  },
  {
    id: 'techLead',
    title: 'Tech lead',
    description:
      'Standups and handovers, the Assistant on issues and code, and AI apps like Claude reading Relay.',
    modules: ['rules', 'standup', 'assistant', 'aiApps'],
  },
  {
    id: 'productOwner',
    title: 'Product owner',
    description:
      'Triage new work into the right place, and follow releases to what ships next.',
    modules: ['rules', 'triage', 'releases'],
  },
  {
    id: 'everything',
    title: 'Everything',
    description: 'Every feature on, to explore or because you use them all.',
    modules: MODULE_IDS,
  },
];

export const ROLE_IDS = ROLES.map((role) => role.id);

/** The modules these roles turn on, each once, in `MODULE_IDS`' order. */
export function modulesForRoles(roles: readonly RoleId[]): ModuleId[] {
  const wanted = new Set(
    ROLES.filter((role) => roles.includes(role.id)).flatMap(
      (role) => role.modules,
    ),
  );
  return MODULE_IDS.filter((id) => wanted.has(id));
}

/** The plugins these roles turn on, each once. */
export function pluginsForRoles(roles: readonly RoleId[]) {
  const seen = new Map<string, 'read' | 'read-write'>();
  for (const role of ROLES.filter((one) => roles.includes(one.id)))
    for (const plugin of role.plugins ?? []) seen.set(plugin.id, plugin.access);
  return [...seen].map(([id, access]) => ({ id, access }));
}
