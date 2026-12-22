import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it, onTestFinished } from 'vitest';
import sharp from 'sharp';
import { CONTENT_DIR, ContentData, derivativeName, isCalendarDate, loadSite, parseSite, splitExhibitions } from '../src/content';
import { dateRange, renderHome } from '../src/views/page';
import { IMAGE_EXT, checkIncoming } from '../scripts/images';

const ROOT = path.join(__dirname, '..');

const read = (name: string) => JSON.parse(fs.readFileSync(path.join(CONTENT_DIR, `${name}.json`), 'utf8'));

/** The repository's content after an edit, checked as the build checks it. */
function parseWith(edit: (data: ContentData) => void) {
  const data: ContentData = { bio: read('bio'), works: read('works'), exhibitions: read('exhibitions'), images: read('images') };
  edit(data);
  return parseSite(data);
}
type Entries = Record<string, unknown>[];

describe('content/*.json', () => {
  it('loads, and every work has its pictures on disk', () => {
    const site = loadSite();
    expect(site.works.length).toBeGreaterThan(0);
    for (const w of site.works) {
      for (const width of w.image.widths) {
        for (const ext of ['avif', 'webp', 'jpg']) {
          const file = path.join(ROOT, 'public', 'img', derivativeName(w.slug, width, w.image.hash, ext));
          expect(fs.existsSync(file), file).toBe(true);
        }
      }
    }
    expect(site.portrait).not.toBeNull();
    expect(site.about.length).toBeGreaterThan(0);
  });

  it('refuses a work whose picture does not exist', () => {
    expect(() => parseWith((d) => ((d.works.works as Entries)[0].image = 'missing'))).toThrow(/works\.json.*missing/);
  });

  it('names the file when an entry is not an object', () => {
    expect(() => parseWith((d) => (d.works.works as unknown[]).push(null))).toThrow(/works\.json: entry \d+ is not an object/);
    expect(() => parseWith((d) => (d.exhibitions.exhibitions as unknown[]).push('x'))).toThrow(
      /exhibitions\.json: entry \d+ is not an object/,
    );
  });

  it('refuses an exhibition date that is not YYYY-MM-DD', () => {
    expect(() => parseWith((d) => ((d.exhibitions.exhibitions as Entries)[0].from = 'March 2027'))).toThrow(
      /exhibitions\.json.*YYYY-MM-DD/,
    );
  });

  it('refuses a day that does not exist, and a show that ends before it opens', () => {
    for (const bad of ['2027-13-05', '2027-04-31', '2026-02-29', '2027-00-10']) {
      expect(isCalendarDate(bad), bad).toBe(false);
      expect(() => parseWith((d) => ((d.exhibitions.exhibitions as Entries)[0].to = bad)), bad).toThrow(
        /exhibitions\.json.*real days/,
      );
    }
    expect(isCalendarDate('2028-02-29')).toBe(true);
    expect(() =>
      parseWith((d) => Object.assign((d.exhibitions.exhibitions as Entries)[0], { from: '2027-05-01', to: '2027-04-01' })),
    ).toThrow(/exhibitions\.json.*ends \(2027-04-01\) before it opens/);
  });

  it('refuses a year that is not a year, and two works with one picture', () => {
    for (const year of ['c. 2025', '', 25, 2026.5]) {
      expect(() => parseWith((d) => ((d.works.works as Entries)[0].year = year)), String(year)).toThrow(/works\.json.*not a year/);
    }
    expect(() =>
      parseWith((d) => {
        const w = d.works.works as Entries;
        w[1].image = w[0].image;
      }),
    ).toThrow(/works\.json.*used by two works/);
  });

  it('refuses a number, null or object where text belongs, naming the file', () => {
    // Each of these once passed the build: a number broke the page on every
    // request, the others were printed as "null" and "[object Object]".
    expect(() => parseWith((d) => ((d.exhibitions.exhibitions as Entries)[0].title = 2026))).toThrow(
      /exhibitions\.json: "title" of exhibition 1 must be text in quotes, not 2026/,
    );
    expect(() => parseWith((d) => (d.bio.bio as unknown[]).push(null))).toThrow(/bio\.json: paragraph \d+ is missing/);
    expect(() => parseWith((d) => ((d.works.works as Entries)[0].medium = {}))).toThrow(/works\.json: "medium" of work/);
    expect(() => parseWith((d) => (d.bio.tagline = 5))).toThrow(/bio\.json: "tagline"/);
  });

  it('refuses a placeholder flag that is not true or false, which would drop the sash', () => {
    for (const bad of ['true', 1, null]) {
      expect(() => parseWith((d) => (d.works.placeholder = bad)), String(bad)).toThrow(/works\.json: "placeholder"/);
    }
  });

  it('refuses a bio without an email', () => {
    expect(() => parseWith((d) => delete d.bio.email)).toThrow(/bio\.json.*email/);
  });

  it('names the file when one is not valid JSON', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'christina-content-'));
    onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.writeFileSync(path.join(dir, 'bio.json'), '{ not json');
    expect(() => loadSite(dir)).toThrow(/content\/bio\.json/);
  });

  it('is a demo while any one file is placeholder data', () => {
    // The flags are set here, not taken from content/: this must hold just the
    // same once the real data has replaced the placeholders.
    const demo = (bio: boolean, works: boolean, exhibitions: boolean) =>
      parseWith((d) => {
        d.bio.placeholder = bio;
        d.works.placeholder = works;
        d.exhibitions.placeholder = exhibitions;
      }).demo;
    expect(demo(true, false, false)).toBe(true);
    expect(demo(false, true, false)).toBe(true);
    expect(demo(false, false, true)).toBe(true);
    expect(demo(false, false, false)).toBe(false);
    expect(parseWith((d) => [d.bio, d.works, d.exhibitions].forEach((f) => delete f.placeholder)).demo).toBe(false);
  });
});

describe('exhibitions', () => {
  const list = [
    { title: 'A', kind: 'Solo', venue: 'V', city: 'C', from: '2027-03-12', to: '2027-04-25' },
    { title: 'B', kind: 'Solo', venue: 'V', city: 'C', from: '2026-05-08', to: '2026-06-14' },
    { title: 'C', kind: 'Group', venue: 'V', city: 'C', from: '2025-10-03', to: '2025-11-09' },
    { title: 'Now', kind: 'Group', venue: 'V', city: 'C', from: '2026-11-01', to: '2026-11-30' },
  ];

  it('splits upcoming (soonest first) from past (latest first)', () => {
    const { upcoming, past } = splitExhibitions(list, new Date('2026-11-08T12:00:00Z'));
    expect(upcoming.map((e) => e.title)).toEqual(['Now', 'A']);
    expect(past.map((e) => e.title)).toEqual(['B', 'C']);
  });

  it('keeps a show Upcoming through the evening of its last day (Central time)', () => {
    // 2027-04-26T03:00Z is still 25 April, 22:00 in Chicago: the show's last day.
    expect(splitExhibitions(list, new Date('2027-04-26T03:00:00Z')).upcoming.map((e) => e.title)).toEqual(['A']);
    // 2027-04-26T06:00Z is 26 April, 01:00 in Chicago: it has closed.
    expect(splitExhibitions(list, new Date('2027-04-26T06:00:00Z')).upcoming).toEqual([]);
  });

  it('moves a show to Past the day after it closes', () => {
    expect(splitExhibitions(list, new Date('2027-04-25T12:00:00Z')).upcoming.map((e) => e.title)).toEqual(['A']);
    expect(splitExhibitions(list, new Date('2027-04-26T12:00:00Z')).upcoming).toEqual([]);
  });

  it('leaves out the section and its link when there are no shows at all', () => {
    const html = renderHome({ ...loadSite(), exhibitions: [] }, { css: 'x', js: 'y' }, new Date('2026-11-08T12:00:00Z'));
    expect(html).not.toMatch(/exhibitions"|>Exhibitions</);
    expect(html).toContain('<a href="#about">About</a>');
  });

  it('dates the © by the site\'s day too (Chicago, not UTC)', () => {
    const site = loadSite();
    const assets = { css: 'x', js: 'y' };
    // 31 December, 9 pm in Chicago, already 1 January in UTC.
    expect(renderHome(site, assets, new Date('2027-01-01T03:00:00Z'))).toContain('© 2026 ');
    expect(renderHome(site, assets, new Date('2027-01-01T07:00:00Z'))).toContain('© 2027 ');
  });

  it('formats date ranges without repeating what both ends share', () => {
    expect(dateRange('2027-03-12', '2027-04-25')).toBe('12 March – 25 April 2027');
    expect(dateRange('2026-05-08', '2026-05-30')).toBe('8 – 30 May 2026');
    expect(dateRange('2026-05-08', '2026-05-08')).toBe('8 May 2026');
    expect(dateRange('2026-12-04', '2027-01-15')).toBe('4 December 2026 – 15 January 2027');
  });
});

describe('the picture pipeline', () => {
  it('refuses incoming pictures that would become the same work, or the portrait', () => {
    expect(() => checkIncoming(['Moon.jpg', 'poppies.png'])).not.toThrow();
    expect(() => checkIncoming(['Moon.jpg', 'moon.png'])).toThrow(/Moon\.jpg and moon\.png.*"moon"/);
    expect(() => checkIncoming(['A B.jpg', 'a-b.jpg'])).toThrow(/"a-b"/);
    expect(() => checkIncoming(['artist.jpg'])).toThrow(/artist/);
    expect(() => checkIncoming(['ßß.jpg'])).toThrow(/rename it/);
  });
});

describe('pictures in the repository', () => {
  // The repo is public and camera photos carry GPS coordinates, the camera and
  // the time in EXIF. Every picture committed must be clean, wherever it sits:
  // originals/ and public/img/, but also the icons in public/ and design/
  // (widened 2026-11-24 after art's originals turned out to carry GPS).
  const files = ['originals', 'public', 'design']
    .map((d) => path.join(ROOT, d))
    .filter((d) => fs.existsSync(d))
    .flatMap((d) => fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, String(f))))
    .filter((f) => IMAGE_EXT.test(f));

  it('there are pictures to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('carry no EXIF, XMP or IPTC (so no GPS, camera or dates)', async () => {
    for (const f of files) {
      const m = await sharp(f).metadata();
      expect(m.exif, `${path.relative(ROOT, f)} has EXIF`).toBeUndefined();
      expect(m.xmp, `${path.relative(ROOT, f)} has XMP`).toBeUndefined();
      expect(m.iptc, `${path.relative(ROOT, f)} has IPTC`).toBeUndefined();
    }
  });
});
