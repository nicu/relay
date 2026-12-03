import { usePlatform } from '../hooks/usePlatform';
import { useTrafficLightsEnd } from '../hooks/useTrafficLightsEnd';
import { useWindowControls } from '../hooks/useWindowControls';
import { GnomeCaptionsPresenter } from '../presenters/GnomeCaptionsPresenter';
import { TrafficLightsPresenter } from '../presenters/TrafficLightsPresenter';
import { WindowsCaptionsPresenter } from '../presenters/WindowsCaptionsPresenter';

interface WindowCaptionsContainerProps {
  /**
   * `lead`: macOS traffic lights, or GNOME's buttons when its layout puts
   * them at the start; `trailing`: Windows' or GNOME's at the end.
   */
  side: 'lead' | 'trailing';
  /** A fixed-size dialog window: never maximized, no maximize button. */
  dialog?: boolean;
}

/**
 * The window controls this platform's frame leaves to us (docs/ui-structure.md
 * › Window chrome), for one side of a title bar; nothing on the other side or
 * when the OS draws the frame.
 */
export function WindowCaptionsContainer({
  side,
  dialog = false,
}: WindowCaptionsContainerProps) {
  const { platform, captions, captionsSide = 'end' } = usePlatform();
  const controls = useWindowControls();
  useTrafficLightsEnd(
    side === 'lead' && platform === 'macos' && captions === 'overlay',
  );
  if (captions === 'frame') return null;
  const ghost = captions === 'overlay';
  const actions = {
    maximized: dialog ? false : controls.maximized,
    onMinimize: controls.minimize,
    onToggleMaximize: controls.toggleMaximize,
    onClose: controls.close,
  };

  const gnomeAt = captionsSide === 'start' ? 'lead' : 'trailing';
  if (platform === 'linux') {
    return side === gnomeAt ? (
      <GnomeCaptionsPresenter
        dialog={dialog}
        closeFirst={captionsSide === 'start'}
        {...actions}
      />
    ) : null;
  }
  if (side === 'lead') {
    // Hidden in fullscreen, where macOS shows its own.
    if (platform !== 'macos' || (!dialog && controls.fullscreen)) return null;
    return <TrafficLightsPresenter ghost={ghost} />;
  }
  if (platform === 'windows') {
    return (
      <WindowsCaptionsPresenter
        ghost={ghost}
        canMaximize={!dialog}
        {...actions}
      />
    );
  }
  return null;
}
