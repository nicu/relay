import {
  FloatingBar,
  FloatingBarButton,
  FloatingBarDivider,
  FloatingBarLabel,
} from '../primitives';

/** `3 selected | Include · Leave out Space · Apply 4 | ✕ Esc`. */
export function DryRunBulkBarPresenter({
  count,
  applyLabel,
  applyDisabled,
  onInclude,
  onLeaveOut,
  onApply,
  onClear,
}: {
  count: number;
  /** "Apply 4". */
  applyLabel: string;
  applyDisabled: boolean;
  onInclude: () => void;
  onLeaveOut: () => void;
  onApply: () => void;
  onClear: () => void;
}) {
  return (
    <FloatingBar label="Selected results">
      <FloatingBarLabel>{count} selected</FloatingBarLabel>
      <FloatingBarDivider />
      <FloatingBarButton label="Include" icon="check" onClick={onInclude} />
      <FloatingBarButton
        label="Leave out"
        icon="circle-slash"
        shortcut="Space"
        onClick={onLeaveOut}
      />
      <FloatingBarButton
        label={applyLabel}
        icon="play"
        disabled={applyDisabled}
        onClick={onApply}
      />
      <FloatingBarDivider />
      <FloatingBarButton label="✕" shortcut="Esc" onClick={onClear} />
    </FloatingBar>
  );
}
