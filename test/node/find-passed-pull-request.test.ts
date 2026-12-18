import { describe, expect, test } from 'vitest';
import { findPassedPullRequest } from '../../scripts/find-passed-pull-request.mjs';

interface Scene {
  tree?: string;
  headTree?: string;
  compare?: string;
  runs?: { created_at: string; conclusion: string; html_url: string }[];
  pulls?: number[];
}

function apiOf(scene: Scene) {
  const asked: string[] = [];
  const get = async (path: string): Promise<unknown> => {
    asked.push(path);
    if (path === '/commits/MERGE') return { parents: [{ sha: 'PARENT' }], commit: { tree: { sha: scene.tree ?? 'T1' } } };
    if (path === '/commits/MERGE/pulls') return (scene.pulls ?? [7]).map((number) => ({ number }));
    if (/^\/pulls\/\d+$/.test(path)) return { head: { sha: 'HEAD0000' } };
    if (path === '/git/commits/HEAD0000') return { tree: { sha: scene.headTree ?? 'T1' } };
    if (path === '/compare/PARENT...HEAD0000') return { status: scene.compare ?? 'ahead' };
    if (path.startsWith('/actions/workflows/ci.yml/runs?head_sha=HEAD0000&event=pull_request')) return { workflow_runs: scene.runs ?? [{ created_at: '2026-12-01T00:00:00Z', conclusion: 'success', html_url: 'https://example.test/run/1' }] };
    throw new Error(`not expected: ${path}`);
  };
  return { get, asked };
}

describe('the pull request whose tests can stand for the ones of a push to main', () => {
  test('when the head of the merged pull request has the same tree as the push, contains the main it was merged into, and its last CI passed, it is found', async () => {
    const { found } = await findPassedPullRequest({ ...apiOf({}), sha: 'MERGE' });
    expect(found).toEqual({ number: 7, head: 'HEAD0000', run: 'https://example.test/run/1' });
  });

  test('when the tree of the push is not the tree of the pull request head (main moved on before the merge), nothing is found and the note says why', async () => {
    const { found, notes } = await findPassedPullRequest({ ...apiOf({ headTree: 'T2' }), sha: 'MERGE' });
    expect(found).toBeNull();
    expect(notes.join('\n')).toContain('is not the tree of this commit');
  });

  test('when the pull request head does not contain the main it was merged into, nothing is found even if the trees are the same', async () => {
    for (const compare of ['behind', 'diverged']) {
      const { found, notes } = await findPassedPullRequest({ ...apiOf({ compare }), sha: 'MERGE' });
      expect(found, compare).toBeNull();
      expect(notes.join('\n')).toContain('does not contain the main');
    }
  });

  test('when the last CI of the head failed after an earlier one passed, nothing is found', async () => {
    const runs = [
      { created_at: '2026-12-01T00:00:00Z', conclusion: 'success', html_url: 'a' },
      { created_at: '2026-12-02T00:00:00Z', conclusion: 'failure', html_url: 'b' },
    ];
    expect((await findPassedPullRequest({ ...apiOf({ runs }), sha: 'MERGE' })).found).toBeNull();
  });

  test('when the head has no finished CI run, nothing is found', async () => {
    const { found, notes } = await findPassedPullRequest({ ...apiOf({ runs: [] }), sha: 'MERGE' });
    expect(found).toBeNull();
    expect(notes.join('\n')).toContain('missing');
  });

  test('when no pull request is attached to the push (a direct push), nothing is found', async () => {
    const { found, notes } = await findPassedPullRequest({ ...apiOf({ pulls: [] }), sha: 'MERGE' });
    expect(found).toBeNull();
    expect(notes).toEqual(['no pull request is attached to the commit']);
  });
});
