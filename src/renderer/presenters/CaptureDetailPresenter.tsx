import { AttachmentImage, Facts, Text, VideoPlayer } from '../primitives';
import styles from './CaptureDetailPresenter.module.css';

/** What a capture shows: its picture, its video, or a recording's findings. */
export type CapturePreview =
  | { kind: 'screenshot'; src: string; name: string; onOpen: () => void }
  | { kind: 'video'; src: string; name: string }
  | {
      kind: 'recording';
      sections: { title: string; lines: string[]; tone: 'bad' | 'plain' }[];
    };

/**
 * One capture in the Captures page's panel: the picture (a click opens it
 * large), the video playing in place, or a recording's failed requests,
 * console errors, slowest requests and what was left out; then its facts.
 */
export function CaptureDetailPresenter({
  preview,
  facts,
}: {
  preview: CapturePreview;
  facts: { label: string; value: string }[];
}) {
  return (
    <div data-testid="capture-detail" className={styles.detail}>
      {preview.kind === 'screenshot' && (
        <AttachmentImage
          testId="capture-detail-picture"
          name={preview.name}
          src={preview.src}
          onOpen={preview.onOpen}
        />
      )}
      {preview.kind === 'video' && (
        <VideoPlayer
          testId="capture-detail-video"
          src={preview.src}
          label={preview.name}
        />
      )}
      {preview.kind === 'recording' &&
        preview.sections.map((section) => (
          <section
            key={section.title}
            data-testid="capture-detail-section"
            className={styles.section}
          >
            <Text testId="capture-detail-section-title" variant="detailFaint">
              {section.title}
            </Text>
            {section.lines.map((line, index) => (
              <Text
                key={index}
                testId="capture-detail-line"
                variant={section.tone === 'bad' ? 'error' : 'mono'}
                as="p"
              >
                {line}
              </Text>
            ))}
          </section>
        ))}
      <Facts
        testId="capture-detail-facts"
        small
        items={facts.map((fact) => ({
          label: fact.label,
          value: <Text variant="detail">{fact.value}</Text>,
        }))}
      />
    </div>
  );
}
