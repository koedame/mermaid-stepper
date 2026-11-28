import { build, type Plugin } from 'esbuild';
import path from 'node:path';
import { buildBundles, define } from '../../../scripts/build.mjs';
import { ROOT } from './fixtures';

/** Builds dist/ fresh, plus the test helpers and a build whose diagram reading always fails. */
export default async function globalSetup(): Promise<void> {
  await buildBundles();
  await build({
    absWorkingDir: ROOT,
    entryPoints: [path.join(ROOT, 'test/e2e/support/harness.ts')],
    bundle: true,
    format: 'iife',
    globalName: '__T',
    target: 'es2020',
    define,
    outfile: path.join(ROOT, 'test-dist/harness.js'),
    logLevel: 'warning',
  });
  const stub = path.join(ROOT, 'test/e2e/support/throwing-read.ts');
  const throwingRead: Plugin = {
    name: 'throwing-read',
    setup(b) {
      b.onResolve({ filter: /diagram\/read\.js$/ }, (args) => (args.importer === stub ? undefined : { path: stub }));
    },
  };
  await buildBundles({ outdir: path.join(ROOT, 'test-dist/faulty'), globalOnly: true, plugins: [throwingRead] });
}
