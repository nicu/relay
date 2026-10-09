import { usePlatform } from '../hooks/usePlatform';
import { useWindowControls } from '../hooks/useWindowControls';
import { DialogTitleBarLayout } from '../layouts/DialogTitleBarLayout';
import { GnomeCaptionsPresenter } from '../presenters/GnomeCaptionsPresenter';
import { TrafficLightsPresenter } from '../presenters/TrafficLightsPresenter';
import { WindowsCaptionsPresenter } from '../presenters/WindowsCaptionsPresenter';
import { Text } from '../primitives';

/** Title bar for fixed-size dialog windows: centred title, per-platform controls. */
export function DialogTitleBarContainer({ title }: { title: string }) {
  const { platform, captions } = usePlatform();
  const controls = useWindowControls();
  const ownsControls = captions !== 'frame';
  const actions = {
    maximized: false,
    onMinimize: controls.minimize,
    onToggleMaximize: controls.toggleMaximize,
    onClose: controls.close,
  };

  let lead = null;
  let trailing = null;
  if (ownsControls && platform === 'macos') {
    lead = <TrafficLightsPresenter ghost={captions === 'overlay'} />;
  } else if (ownsControls && platform === 'windows') {
    trailing = (
      <WindowsCaptionsPresenter
        ghost={captions === 'overlay'}
        canMaximize={false}
        {...actions}
      />
    );
  } else if (ownsControls && platform === 'linux') {
    trailing = <GnomeCaptionsPresenter dialog {...actions} />;
  }

  return (
    <DialogTitleBarLayout
      platform={platform}
      lead={lead}
      title={<Text variant="windowTitle">{title}</Text>}
      captions={trailing}
    />
  );
}
