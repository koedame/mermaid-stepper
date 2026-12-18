import { pathToFileURL } from 'node:url';

/**
 * The jobs of the browser tests: one per project of the Playwright config, and a project that says
 * `metadata.shards` is split into that many jobs, each running its part of the tests (`--shard`).
 *
 * @param {{ name: string, metadata: { browser: string, shards?: number } }[]} projects
 * @returns {{ name: string, browser: string, shard: string, label: string, id: string }[]}
 */
export function browserJobs(projects) {
  return projects.flatMap(({ name, metadata: { browser, shards = 1 } }) => {
    if (shards === 1) return [{ name, browser, shard: '', label: name, id: name }];
    return Array.from({ length: shards }, (_, i) => ({
      name,
      browser,
      shard: `${i + 1}/${shards}`,
      label: `${name}, part ${i + 1} of ${shards}`,
      id: `${name}-part-${i + 1}-of-${shards}`,
    }));
  });
}

// Reads the JSON of `playwright test --list --reporter=json` on the standard input and prints the jobs.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  console.log(JSON.stringify(browserJobs(JSON.parse(text).config.projects)));
}
