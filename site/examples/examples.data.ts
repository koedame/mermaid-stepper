// The examples, read at build time, for the gallery, the pages of the examples and the playground.
import { defineLoader } from 'vitepress';
import { loadExamples, playgroundHash, type Example } from '../.vitepress/examples.ts';

export interface ExampleData extends Example {
  /** The address fragment that opens the example in the playground. */
  hash: string;
}

declare const data: ExampleData[];
export { data };

export default defineLoader({
  watch: ['../../examples/*.mmd', './*.mmd'],
  load: (): ExampleData[] => loadExamples().map((e) => ({ ...e, hash: playgroundHash(e.source) })),
});
