// zod as typemockr sees it (tsconfig.mocks.json): opaque. typemockr follows
// the data models' imports into the registries, whose operations are zod
// schemas (src/shared/operations.ts); walking zod's own types overflows its
// stack, and no mock is made from them (scripts/trim-mocks.mjs drops the
// registries' files).
export type ZodType<T = unknown> = { readonly __output: T };
export type ZodVoid = ZodType<void>;
export declare namespace z {
  type ZodType<T = unknown> = { readonly __output: T };
  type ZodVoid = ZodType<void>;
  type input<T> = T extends ZodType<infer O> ? O : never;
  type output<T> = T extends ZodType<infer O> ? O : never;
  type infer<T> = output<T>;
}
export declare const z: Record<string, (...args: unknown[]) => any>;
