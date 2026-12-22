import fs from 'fs';
import path from 'path';
import { expect, it } from 'vitest';

/* The Node major is written in the Dockerfile, in every workflow and in
   package.json, and the three move together (CLAUDE.md). Dependabot proposes
   each on its own, so a bump of one alone has to fail here. */

const ROOT = path.join(__dirname, '..');
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

it('uses one Node major in the image, the workflows and the types', () => {
  const majors: [string, string][] = [];
  for (const m of read('Dockerfile').matchAll(/^FROM node:(\d+)/gm)) majors.push(['Dockerfile', m[1]]);
  for (const f of fs.readdirSync(path.join(ROOT, '.github/workflows'))) {
    for (const m of read(`.github/workflows/${f}`).matchAll(/node-version:\s*['"]?(\d+)/g)) majors.push([f, m[1]]);
  }
  majors.push(['@types/node', JSON.parse(read('package.json')).devDependencies['@types/node'].match(/\d+/)[0]]);
  expect(majors.length).toBeGreaterThan(5);
  expect(new Set(majors.map(([, v]) => v)).size, JSON.stringify(majors)).toBe(1);
});
