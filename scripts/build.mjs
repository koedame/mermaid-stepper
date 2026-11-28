// Builds the files in dist/: the <script> file, the two ES module entries and the type definitions.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

export const define = {
  __VERSION__: JSON.stringify(pkg.version),
  __MERMAID_RANGE__: JSON.stringify(pkg.peerDependencies.mermaid),
};

const banner = `/*! mermaid-stepper ${pkg.version} | MIT License | https://github.com/koedame/mermaid-stepper */`;

/**
 * Builds the JavaScript bundles into `outdir`. `plugins` lets tests swap a module.
 * @param {{ outdir?: string, plugins?: import('esbuild').Plugin[], entry?: string, globalOnly?: boolean }} [options]
 */
export async function buildBundles({ outdir = `${root}dist`, plugins = [], entry = `${root}src/global.ts`, globalOnly = false } = {}) {
  const common = { absWorkingDir: root, bundle: true, target: 'es2020', define, legalComments: 'none', logLevel: 'warning', plugins };
  await build({ ...common, entryPoints: [entry], format: 'iife', globalName: 'mermaidStepper', minify: true, banner: { js: banner }, outfile: `${outdir}/mermaid-stepper.min.js` });
  if (globalOnly) return;
  await build({ ...common, entryPoints: [`${root}src/index.ts`], format: 'esm', banner: { js: banner }, outfile: `${outdir}/index.js` });
  // The drop-in entry keeps `mermaid` and `./index.js` as imports, so it shares the one copy of the library.
  await build({ ...common, bundle: false, entryPoints: [`${root}src/mermaid.ts`], format: 'esm', banner: { js: banner }, outfile: `${outdir}/mermaid.js` });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  rmSync(`${root}dist`, { recursive: true, force: true });
  await buildBundles();
  execFileSync(process.execPath, [`${root}node_modules/typescript/bin/tsc`, '-p', `${root}tsconfig.json`, '--emitDeclarationOnly'], { stdio: 'inherit' });
  rmSync(`${root}dist/global.d.ts`, { force: true });
}
