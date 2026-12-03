import { useEffect, type ComponentType } from 'react';
import { useCaptures } from '../data/useCaptures';
import { useErrors } from '../data/useErrors';
import { useInbox } from '../data/useInbox';
import { useIssueList } from '../data/useIssueList';
import { useRules } from '../data/useRules';
import { useSkills } from '../data/useSkills';
import { useStore } from '../hooks/useStore';

/**
 * Whether a split page's list has nothing to show beside it (docs/ui-structure.md
 * › Page layouts): its right side closes then, instead of an empty panel.
 * Draws nothing; reads only the shown page's data, and says so once it has
 * loaded (null while it loads: the panel stays as it was).
 */
export function SplitEmptyContainer({
  pageId,
  onChange,
}: {
  pageId: string;
  onChange: (empty: boolean | null) => void;
}) {
  const Probe = PROBES[pageId];
  if (!Probe) return <Report empty={null} onChange={onChange} />;
  return <Probe onChange={onChange} />;
}

type ProbeProps = { onChange: (empty: boolean | null) => void };

function Report({ empty, onChange }: ProbeProps & { empty: boolean | null }) {
  useEffect(() => onChange(empty), [empty, onChange]);
  return null;
}

function InboxProbe({ onChange }: ProbeProps) {
  const data = useInbox().data;
  const empty = data ? data.items.length + data.snoozed.length === 0 : null;
  return <Report empty={empty} onChange={onChange} />;
}

function TriageProbe({ onChange }: ProbeProps) {
  const items = useIssueList('triage').data;
  const empty = items ? items.length === 0 : null;
  return <Report empty={empty} onChange={onChange} />;
}

function ErrorsProbe({ onChange }: ProbeProps) {
  const items = useErrors(null).data?.items;
  const empty = items ? items.length === 0 : null;
  return <Report empty={empty} onChange={onChange} />;
}

function CapturesProbe({ onChange }: ProbeProps) {
  const items = useCaptures().data;
  const empty = items ? items.length === 0 : null;
  return <Report empty={empty} onChange={onChange} />;
}

function RulesProbe({ onChange }: ProbeProps) {
  const items = useRules().data?.rules;
  const empty = items ? items.length === 0 : null;
  return <Report empty={empty} onChange={onChange} />;
}

function SkillsProbe({ onChange }: ProbeProps) {
  const items = useSkills().data;
  const empty = items ? items.length === 0 : null;
  return <Report empty={empty} onChange={onChange} />;
}

function PlaybooksProbe({ onChange }: ProbeProps) {
  const empty = useStore('playbooks').length === 0;
  return <Report empty={empty} onChange={onChange} />;
}

/** Each split page's list, but the Timesheet's, which waits for a selection. */
const PROBES: Readonly<Record<string, ComponentType<ProbeProps>>> = {
  inbox: InboxProbe,
  triage: TriageProbe,
  errors: ErrorsProbe,
  captures: CapturesProbe,
  rules: RulesProbe,
  skills: SkillsProbe,
  playbooks: PlaybooksProbe,
};
