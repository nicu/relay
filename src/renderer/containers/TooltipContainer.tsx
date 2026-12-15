import { usePlatform } from '../hooks/usePlatform';
import { useTooltip } from '../hooks/useTooltip';
import { Tooltip } from '../primitives';
import { tooltipRows } from '../view-models/tooltip';

/**
 * The window's tooltip: any control with `data-tooltip` names itself and
 * its keys (`data-shortcut`) as Relay draws them, each cap lit while its
 * key is held (`useTooltip`). One per window, mounted beside the menus.
 */
export function TooltipContainer() {
  const { platform } = usePlatform();
  const { target, held } = useTooltip();
  if (!target) return null;
  return (
    <Tooltip
      anchor={target.element}
      rows={tooltipRows(target.text, target.shortcut, platform, held)}
    />
  );
}
