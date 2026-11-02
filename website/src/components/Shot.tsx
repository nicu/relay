import useBaseUrl from '@docusaurus/useBaseUrl';
import ThemedImage from '@theme/ThemedImage';

/**
 * A screenshot made by a guide script (e2e/guides/), in the reader's theme:
 * `name` is `<page>/<what>`, as the script's `shot()` named it.
 */
export default function Shot({ name, alt }: { name: string; alt: string }) {
  return (
    <figure className="shot">
      <ThemedImage
        alt={alt}
        sources={{
          light: useBaseUrl(`/shots/${name}.light.png`),
          dark: useBaseUrl(`/shots/${name}.dark.png`),
        }}
      />
    </figure>
  );
}
