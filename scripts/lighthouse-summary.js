// Reads the Lighthouse runs that scripts/lighthouse-gate.sh made, once each,
// and prints the verdict. Exit code 1 when a category is below its floor.
//
//   node scripts/lighthouse-summary.js <report prefix> <runs>
//
// Performance is judged on the median run (Lighthouse's own advice for its
// run-to-run variance); accessibility, best practices and SEO must hold in
// every run, since a drop there is a real defect, never noise. The median
// run's report becomes <prefix>.report.{json,html} and the per-run files go;
// if anything here throws first, they are all still there to look at.
'use strict';
const fs = require('fs');
const path = require('path');

const FLOORS = { performance: 90, accessibility: 100, 'best-practices': 100, seo: 100 };
const [prefix, runsArg] = process.argv.slice(2);
const runs = Array.from({ length: Number(runsArg) }, (_, i) => {
  const n = i + 1;
  return { n, report: JSON.parse(fs.readFileSync(path.resolve(`${prefix}-run${n}.report.json`), 'utf8')) };
});
// A category a run could not score counts as 0, so it fails rather than throws.
const score = (r, cat) => Math.round((r.report.categories[cat]?.score ?? 0) * 100);

const byPerf = [...runs].sort((a, b) => score(a, 'performance') - score(b, 'performance'));
const median = byPerf[Math.floor(byPerf.length / 2)];
console.log(`Lighthouse performance per run: ${runs.map((r) => score(r, 'performance')).join(' ')} (median: run ${median.n})`);

let failed = false;
for (const [cat, floor] of Object.entries(FLOORS)) {
  const value = cat === 'performance' ? score(median, cat) : Math.min(...runs.map((r) => score(r, cat)));
  if (value < floor) {
    console.log(`::error::Lighthouse ${cat} is ${value}, below ${floor}`);
    failed = true;
  } else {
    console.log(`Lighthouse ${cat}: ${value} (floor ${floor})`);
  }
}

// What lost points in the median run, so nobody has to open the report to start fixing.
const audits = median.report.audits ?? {};
for (const [id, a] of Object.entries(audits)) {
  if (a.score !== null && a.score < 0.9 && !['informative', 'notApplicable', 'manual'].includes(a.scoreDisplayMode)) {
    console.log(`  below 90: ${id} ${a.displayValue || ''}`);
  }
}
for (const k of ['first-contentful-paint', 'largest-contentful-paint', 'cumulative-layout-shift', 'total-blocking-time', 'total-byte-weight']) {
  console.log(`  ${k}: ${audits[k]?.displayValue ?? 'not measured'}`);
}

for (const ext of ['json', 'html']) {
  fs.copyFileSync(`${prefix}-run${median.n}.report.${ext}`, `${prefix}.report.${ext}`);
  for (const { n } of runs) fs.rmSync(`${prefix}-run${n}.report.${ext}`);
}
process.exitCode = failed ? 1 : 0;
