// Runs `npm audit` and fails on any advisory that is not listed below with a reason.
import { execFileSync } from 'node:child_process';

/**
 * Advisories accepted for now. Each entry names the advisory, the package and why it does not
 * affect this project. Remove an entry once the advisory no longer shows up.
 */
const OLD_MERMAID = 'Only in the copies of old Mermaid releases the browser tests run against to check the oldest supported versions (10.9, 11.0.0 and 12.0.0, as test fixtures). The tests draw only their own diagrams in a headless browser, and the published package has no dependencies.';
const ACCEPTED = [
  {
    id: 'GHSA-238p-pmpm-9mq7',
    package: 'katex',
    reason: 'Only the test copies of Mermaid 10, 11 and 12.0 depend on KaTeX below 0.18.2, and no Mermaid 10 or 11 release depends on a fixed KaTeX. The tests draw no math. The published package has no dependencies.',
  },
  ...['GHSA-2v8p-3f2j-5mp7', 'GHSA-6m6c-36f7-fhxh', 'GHSA-6x64-9x62-f2gx', 'GHSA-7rqq-prvp-x9jh', 'GHSA-87f9-hvmw-gh4p', 'GHSA-c4c3-pg64-4m4v', 'GHSA-ghcm-xqfw-q4vr', 'GHSA-xcj9-5m2h-648r']
    .map((id) => ({ id, package: 'mermaid', reason: OLD_MERMAID })),
  ...['GHSA-f23m-r3pf-42rh', 'GHSA-r5fr-rjxr-66jc', 'GHSA-xxjr-mmjv-4gpg']
    .map((id) => ({ id, package: 'lodash-es', reason: `Pinned by the parser of Mermaid 11.0.0 and 12.0.0. ${OLD_MERMAID}` })),
  { id: 'GHSA-w5hq-g745-h8pq', package: 'uuid', reason: `A dependency of Mermaid 11.0.0. ${OLD_MERMAID}` },
];

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
let report;
try {
  report = execFileSync(npm, ['audit', '--json'], { encoding: 'utf8' });
} catch (error) {
  // npm audit exits with 1 when it finds anything; the report is still on stdout.
  report = error.stdout;
}
const { vulnerabilities = {} } = JSON.parse(report);

const found = new Map();
for (const v of Object.values(vulnerabilities)) {
  for (const via of v.via) {
    if (typeof via !== 'object') continue;
    const id = /GHSA-[\w-]+/.exec(via.url ?? '')?.[0] ?? String(via.source);
    found.set(`${id} ${via.name}`, { id, package: via.name, severity: via.severity, title: via.title, url: via.url });
  }
}

let failed = false;
for (const f of found.values()) {
  const accepted = ACCEPTED.find((a) => a.id === f.id && a.package === f.package);
  if (accepted) {
    console.log(`accepted: ${f.id} (${f.severity}) in ${f.package}: ${f.title}\n  ${accepted.reason}`);
  } else {
    console.error(`NOT ACCEPTED: ${f.id} (${f.severity}) in ${f.package}: ${f.title}\n  ${f.url}`);
    failed = true;
  }
}
for (const a of ACCEPTED) {
  if (![...found.values()].some((f) => f.id === a.id && f.package === a.package)) {
    console.log(`no longer reported, remove it from the list: ${a.id} in ${a.package}`);
  }
}
console.log(failed ? 'npm audit: advisories need attention.' : `npm audit: ${found.size} advisory(ies), all accepted.`);
process.exit(failed ? 1 : 0);
