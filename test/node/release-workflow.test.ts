import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const workflow = readFileSync(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
const [head = '', jobs = ''] = workflow.split(/^jobs:\n/m);
const [build = '', stage = ''] = jobs.split(/^ {2}stage:\n/m);
const commands = (job: string) => [...job.matchAll(/^\s+(?:- )?run: (.*)$/gm)].map((m) => m[1]);

describe('the release workflow', () => {
  test('when it is read, only the job that stages on npm can mint the OIDC token', () => {
    expect(head).not.toContain('id-token');
    expect(build).not.toContain('id-token: write');
    expect(stage).toContain('id-token: write');
  });

  test('when it is read, the job that can mint the token installs no dependency and runs nothing from the repository', () => {
    expect(stage).not.toMatch(/npm (ci|install|run|test|exec)|npx |node scripts\//);
    expect(commands(stage).at(-1)).toBe('npm stage publish --ignore-scripts --registry https://registry.npmjs.org/');
  });

  test('when it is read, the version is staged and never published directly', () => {
    expect(workflow).not.toMatch(/^\s+(?:- )?run: npm publish/m);
  });

  test('when it is read, the checks before publishing run so that an Unreleased section stops them, before the build is handed on', () => {
    expect(commands(build)).toContain('node scripts/prepublish.mjs');
    expect(build.indexOf('run: node scripts/prepublish.mjs')).toBeLessThan(build.indexOf('actions/upload-artifact'));
  });
});
