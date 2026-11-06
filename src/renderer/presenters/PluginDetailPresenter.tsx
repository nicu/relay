import type { IssueLinkActions } from '../primitives';
import { Facts, Text } from '../primitives';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './PluginDetailPresenter.module.css';

/**
 * A plugin view row's detail, in the right panel: its title, the plugin's
 * Markdown (drawn as the app's rich text, every link's host shown), then
 * its key/value pairs.
 */
export function PluginDetailPresenter({
  title,
  markdown,
  fields,
  linkFor,
  onOpenUrl,
}: {
  title: string;
  markdown?: string;
  fields: { label: string; value: string }[];
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
}) {
  return (
    <div className={styles.detail} data-testid="plugin-detail">
      <Text testId="plugin-detail-title" variant="title">
        {title}
      </Text>
      {markdown && (
        <MarkdownPresenter
          testId="plugin-detail-markdown"
          text={markdown}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
          revealLinkTargets
        />
      )}
      {fields.length > 0 && (
        <Facts
          testId="plugin-detail-fields"
          items={fields.map((field) => ({
            label: field.label,
            value: <Text variant="body">{field.value}</Text>,
          }))}
        />
      )}
    </div>
  );
}
