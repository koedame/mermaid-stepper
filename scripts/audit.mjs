// Runs `npm audit` and fails on any advisory that is not listed below with a reason, and when
// the audit itself does not run. `node scripts/audit.mjs` audits the library's dependencies;
// `node scripts/audit.mjs site` audits the website's (site/package-lock.json), and
// `node scripts/audit.mjs examples/slidev` those of the Slidev example (examples/slidev/package-lock.json).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Advisories accepted for now, for the library, for the website and for the Slidev example. Each entry names the advisory,
 * the package, the installed versions it is accepted for, and why it does not affect this project.
 * Remove an entry once the advisory no longer shows up.
 */
export const ACCEPTED_SITE = [];
export const ACCEPTED_SLIDEV = [];

export const ACCEPTED = [
  {
    id: 'GHSA-238p-pmpm-9mq7',
    package: 'katex',
    versions: ['0.16.47'],
    reason: 'Every Mermaid 10 and 11 release depends on KaTeX 0.16, below the fixed 0.18.2; only the copies of Mermaid 10.9.8 (to check a version outside the supported ones) and Mermaid 11 that the browser tests run use it. The tests draw no math, and the published package has no dependencies.',
  },
];

/**
 * Judges an `npm audit --json` report against the accepted list. `versionsOf(path)` gives the
 * installed version at a path such as `node_modules/katex`. Returns the lines to print and
 * whether the check failed.
 */
export function judge(report, versionsOf, accepted = ACCEPTED) {
  if (!report || typeof report !== 'object' || report.error || !report.vulnerabilities || !report.metadata) {
    return { failed: true, lines: [`npm audit did not report on the dependencies: ${JSON.stringify(report?.error ?? report).slice(0, 500)}`] };
  }
  const found = new Map();
  for (const v of Object.values(report.vulnerabilities)) {
    const versions = [...new Set((v.nodes ?? []).map(versionsOf))].sort();
    for (const via of v.via) {
      if (typeof via !== 'object') continue;
      const id = /GHSA-[\w-]+/.exec(via.url ?? '')?.[0] ?? String(via.source);
      const key = `${id} ${via.name}`;
      const seen = found.get(key);
      if (seen) seen.versions = [...new Set([...seen.versions, ...versions])].sort();
      else found.set(key, { id, package: via.name, versions, severity: via.severity, title: via.title, url: via.url });
    }
  }
  const lines = [];
  let failed = false;
  for (const f of found.values()) {
    const entry = accepted.find((a) => a.id === f.id && a.package === f.package);
    const outside = entry ? f.versions.filter((v) => !entry.versions.includes(v)) : f.versions;
    if (entry && outside.length === 0) {
      lines.push(`accepted: ${f.id} (${f.severity}) in ${f.package} ${f.versions.join(', ')}: ${f.title}\n  ${entry.reason}`);
    } else {
      lines.push(`NOT ACCEPTED: ${f.id} (${f.severity}) in ${f.package} ${outside.join(', ')}: ${f.title}\n  ${f.url}`);
      failed = true;
    }
  }
  for (const a of accepted) {
    if (![...found.values()].some((f) => f.id === a.id && f.package === a.package)) {
      lines.push(`no longer reported, remove it from the list: ${a.id} in ${a.package}`);
    }
  }
  lines.push(failed ? 'npm audit: advisories need attention.' : `npm audit: ${found.size} advisory(ies), all accepted.`);
  return { failed, lines };
}

/** Runs `npm audit --json` in `cwd`. It exits with 1 when it finds advisories; any other failure is thrown. */
function runAudit(cwd) {
  // The npm that runs this script (`npm run audit`), started with Node itself, works on every platform.
  const cli = process.env.npm_execpath;
  const [command, args] = cli ? [process.execPath, [cli, 'audit', '--json']] : ['npm', ['audit', '--json']];
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', shell: !cli && process.platform === 'win32' });
  } catch (error) {
    if (error.status === 1 && typeof error.stdout === 'string' && error.stdout.trim() !== '') return error.stdout;
    throw error;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The folder to audit, and what is accepted there: the library (no argument), the website or the Slidev example.
  const TARGETS = { site: ['../site/', ACCEPTED_SITE], 'examples/slidev': ['../examples/slidev/', ACCEPTED_SLIDEV] };
  const target = process.argv[2];
  if (target !== undefined && !(target in TARGETS)) {
    console.error(`audit: unknown target "${target}" (use ${Object.keys(TARGETS).join(' or ')}, or no argument for the library)`);
    process.exit(2);
  }
  const [where, accepted] = target === undefined ? ['../', ACCEPTED] : TARGETS[target];
  const folder = new URL(where, import.meta.url);
  const lock = JSON.parse(readFileSync(new URL('package-lock.json', folder), 'utf8'));
  const versionsOf = (path) => lock.packages?.[path]?.version ?? `unknown (${path})`;
  const { failed, lines } = judge(JSON.parse(runAudit(fileURLToPath(folder))), versionsOf, accepted);
  for (const line of lines) (line.startsWith('NOT ACCEPTED') || failed ? console.error : console.log)(line);
  process.exit(failed ? 1 : 0);
}
