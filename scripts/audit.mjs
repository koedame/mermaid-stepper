// Runs `npm audit` and fails on any advisory that is not listed below with a reason.
import { execFileSync } from 'node:child_process';

/**
 * Advisories accepted for now. Each entry names the advisory, the package and why it does not
 * affect this project. Remove an entry once the advisory no longer shows up.
 */
const ACCEPTED = [
  {
    id: 'GHSA-238p-pmpm-9mq7',
    package: 'katex',
    reason: 'Only the test copies of Mermaid 10 and 11 depend on KaTeX below 0.18.2, and no Mermaid 10 or 11 release depends on a fixed KaTeX. The tests draw no math. The published package has no dependencies.',
  },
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
