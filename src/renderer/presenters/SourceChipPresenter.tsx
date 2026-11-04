import { PropChip, type IconName } from '../primitives';

/**
 * Where a piece of evidence comes from, as a chip (`PAY-7 · Acceptance
 * criteria`, `9c1d2e0 · relay-web`); a click opens it when it can open.
 */
export function SourceChipPresenter({
  icon,
  label,
  onOpen,
}: {
  icon: IconName;
  label: string;
  onOpen?: () => void;
}) {
  return (
    <PropChip
      testId={{ id: 'knowledge-source', 'data-source': label }}
      icon={icon}
      title={onOpen ? `Open ${label}` : label}
      onClick={onOpen}
    >
      {label}
    </PropChip>
  );
}
