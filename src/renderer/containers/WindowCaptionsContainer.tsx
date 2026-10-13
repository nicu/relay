import { usePlatform } from '../hooks/usePlatform';
import { useWindowControls } from '../hooks/useWindowControls';
import { GnomeCaptionsPresenter } from '../presenters/GnomeCaptionsPresenter';
import { TrafficLightsPresenter } from '../presenters/TrafficLightsPresenter';
import { WindowsCaptionsPresenter } from '../presenters/WindowsCaptionsPresenter';

interface WindowCaptionsContainerProps {
  /** `lead`: macOS traffic lights; `trailing`: Windows or GNOME buttons. */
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
  const { platform, captions } = usePlatform();
  const controls = useWindowControls();
  if (captions === 'frame') return null;
  const ghost = captions === 'overlay';
  const actions = {
    maximized: dialog ? false : controls.maximized,
    onMinimize: controls.minimize,
    onToggleMaximize: controls.toggleMaximize,
    onClose: controls.close,
  };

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
  if (platform === 'linux') {
    return <GnomeCaptionsPresenter dialog={dialog} {...actions} />;
  }
  return null;
}
