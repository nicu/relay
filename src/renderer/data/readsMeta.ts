import type { Source } from '../../shared/data/tables';

/**
 * What a cached read reads, kept on its entry (`meta`): a `data:changed`
 * naming one of these reads it again (client.ts).
 */
export const readsMeta = (reads: readonly Source[]) => ({ reads });
