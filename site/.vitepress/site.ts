// Names and addresses used across the site, and the files of the repository it is built from.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SITE_URL = 'https://mermaid-stepper.koeda.me';
export const REPO_URL = 'https://github.com/koedame/mermaid-stepper';
export const NPM_URL = 'https://www.npmjs.com/package/mermaid-stepper';

/** The repository root, one level above site/. */
export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The library's package.json: its version and the Mermaid versions it supports. */
export const PACKAGE = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
  version: string;
  description: string;
  peerDependencies: { mermaid: string };
};

/** The one-sentence description of the library, used for the home page and the structured data. */
export const TAGLINE = 'Step-by-step animation for Mermaid flowcharts and state diagrams, written as plain Mermaid comments.';
