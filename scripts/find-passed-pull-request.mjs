import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SETTLED = ['ahead', 'identical'];

/**
 * @param {{ get: (path: string) => Promise<any>, sha: string }} api
 * @returns {Promise<{ found: { number: number, head: string, run: string } | null, notes: string[] }>}
 */
export async function findPassedPullRequest({ get, sha }) {
  const notes = [];
  const commit = await get(`/commits/${sha}`);
  const parent = commit.parents[0]?.sha;
  if (!parent) return { found: null, notes: ['the commit has no parent'] };
  const pulls = await get(`/commits/${sha}/pulls`);
  if (pulls.length === 0) notes.push('no pull request is attached to the commit');
  for (const { number } of pulls) {
    const head = (await get(`/pulls/${number}`)).head.sha;
    const headTree = (await get(`/git/commits/${head}`)).tree.sha;
    if (headTree !== commit.commit.tree.sha) {
      notes.push(`#${number}: the tree of its head ${head.slice(0, 7)} is not the tree of this commit`);
      continue;
    }
    const { status } = await get(`/compare/${parent}...${head}`);
    if (!SETTLED.includes(status)) {
      notes.push(`#${number}: its head ${head.slice(0, 7)} does not contain the main it was merged into (${status})`);
      continue;
    }
    const { workflow_runs: runs } = await get(`/actions/workflows/ci.yml/runs?head_sha=${head}&event=pull_request&status=completed&per_page=100`);
    const latest = [...runs].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (latest?.conclusion !== 'success') {
      notes.push(`#${number}: the last CI of its head ${head.slice(0, 7)} is ${latest?.conclusion ?? 'missing'}`);
      continue;
    }
    return { found: { number, head, run: latest.html_url }, notes };
  }
  return { found: null, notes };
}

function githubGet(repo, token) {
  return async (path) => {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  };
}

async function main() {
  const { GITHUB_EVENT_NAME, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_TOKEN, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
  let same = false;
  let lines;
  if (GITHUB_EVENT_NAME !== 'push') {
    lines = [`Browser tests run: this is a ${GITHUB_EVENT_NAME}, not a push to main.`];
  } else {
    try {
      const { found, notes } = await findPassedPullRequest({ get: githubGet(GITHUB_REPOSITORY, GITHUB_TOKEN), sha: GITHUB_SHA });
      same = found !== null;
      lines = found
        ? [`Browser tests skipped: pull request #${found.number} passed them on this very tree (head ${found.head.slice(0, 7)}): ${found.run}`]
        : ['Browser tests run: no pull request has passed them on this tree.', ...notes.map((n) => `- ${n}`)];
    } catch (e) {
      lines = [`Browser tests run: the pull request could not be looked up (${e instanceof Error ? e.message : e}).`];
    }
  }
  console.log(lines.join('\n'));
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `same=${same}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
