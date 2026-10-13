import { usePlatform } from '../hooks/usePlatform';
import { DialogTitleBarLayout } from '../layouts/DialogTitleBarLayout';
import { Text } from '../primitives';
import { WindowCaptionsContainer } from './WindowCaptionsContainer';

/** Title bar for fixed-size dialog windows: centred title, per-platform controls. */
export function DialogTitleBarContainer({ title }: { title: string }) {
  const { platform } = usePlatform();
  return (
    <DialogTitleBarLayout
      platform={platform}
      lead={<WindowCaptionsContainer side="lead" dialog />}
      title={<Text variant="windowTitle">{title}</Text>}
      captions={<WindowCaptionsContainer side="trailing" dialog />}
    />
  );
}
