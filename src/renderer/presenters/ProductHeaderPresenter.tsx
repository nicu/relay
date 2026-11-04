import type { ProductSection } from '../../shared/pages';
import {
  GhostButton,
  HeaderBar,
  Loader,
  Segmented,
  Text,
  type SegmentedOption,
} from '../primitives';

/**
 * The Product page's header: its name, the sections (Ask · Concepts ·
 * Glossary · Conflicts), the indexing status (`Indexed 14:05 · 42
 * concepts`, or the run's progress) and Sync.
 */
export function ProductHeaderPresenter({
  section,
  sections,
  status,
  syncLabel,
  syncShortcut,
  onSection,
  onSync,
}: {
  section: ProductSection;
  sections: readonly SegmentedOption<ProductSection>[];
  status: { text: string; busy: boolean; tone: 'quiet' | 'error' };
  syncLabel: string;
  syncShortcut?: string;
  onSection: (section: ProductSection) => void;
  onSync: () => void;
}) {
  return (
    <HeaderBar
      testId="product-header"
      controls
      tabs={
        <Segmented
          testId="product-sections"
          label="Product sections"
          options={sections}
          value={section}
          onChange={onSection}
        />
      }
      actions={
        <>
          {status.busy ? (
            <Loader testId="product-status" size="inline" label={status.text} />
          ) : (
            <Text
              testId="product-status"
              variant={status.tone === 'error' ? 'error' : 'meta'}
            >
              {status.text}
            </Text>
          )}
          <GhostButton
            testId="product-sync"
            icon="sync"
            label={syncLabel}
            shortcut={syncShortcut}
            onClick={onSync}
          />
        </>
      }
    >
      <Text testId="product-title" variant="viewTitle" as="h1">
        Product
      </Text>
    </HeaderBar>
  );
}
