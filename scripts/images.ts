/**
 * The image pipeline. Run with `npm run images` after adding or replacing
 * pictures; commit what it writes.
 *
 *  1. Import: anything in images-incoming/ (the works) and assets/c1.png (the
 *     portrait) becomes a master under originals/: rotated upright, sRGB,
 *     at most MASTER_MAX px on the long edge, JPEG, and with NO metadata.
 *     Camera photos carry GPS coordinates, camera model and dates in EXIF,
 *     and this repo is public, so nothing of that may reach git. The source
 *     file is then removed from the incoming folder ("moved").
 *  2. Derivatives: every master is written to public/img at several widths in
 *     AVIF, WebP and JPEG. File names carry a content hash, so the server can
 *     cache them for a year and a replaced picture still reaches everyone.
 *  3. content/images.json records sizes, widths, hash and a muted dominant
 *     colour (painted behind each picture while it loads).
 *  4. The favicon set is rendered from a crop of one work (FAVICON_CROP), or
 *     from public/favicon.svg when no crop is set.
 *
 * Deterministic: re-running with nothing changed rewrites nothing.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os from 'os';
import sharp from 'sharp';
import { derivativeName, type ImageEntry } from '../src/content';

const ROOT = path.join(__dirname, '..');
const INCOMING = path.join(ROOT, 'images-incoming');
const PORTRAIT_IN = path.join(ROOT, 'assets', 'c1.png');
const ORIGINALS = path.join(ROOT, 'originals');
const WORKS_DIR = path.join(ORIGINALS, 'works');
const PORTRAIT = path.join(ORIGINALS, 'artist.jpg');
const OUT = path.join(ROOT, 'public', 'img');
const MANIFEST = path.join(ROOT, 'content', 'images.json');
const PUBLIC = path.join(ROOT, 'public');

const MASTER_MAX = 3200;
const WORK_WIDTHS = [480, 800, 1200, 1800, 2400];
const PORTRAIT_WIDTHS = [400, 700, 1000];
const QUALITY = { avif: 52, webp: 78, jpeg: 80 };
/** Bump to regenerate every derivative after changing the settings above. */
const SETTINGS_VERSION = 1;

/** What the pipeline imports, and what the no-metadata test looks at. */
export const IMAGE_EXT = /\.(jpe?g|png|webp|tiff?|heic|avif)$/i;

type ImageManifest = { works: Record<string, ImageEntry>; artist: ImageEntry | null };

/** Upright, sRGB, bounded, metadata-free JPEG. sharp writes no EXIF, XMP or
 *  IPTC unless asked to (withMetadata / keepExif), and none is asked for. */
async function toMaster(src: string, dest: string): Promise<void> {
  const buf = await sharp(src)
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize({ width: MASTER_MAX, height: MASTER_MAX, fit: 'inside', withoutEnlargement: true })
    .toColorspace('srgb')
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
}

export function slugOf(file: string): string {
  return path
    .basename(file, path.extname(file))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The incoming pictures, checked before anything is written or removed:
 *  two files that turn into the same slug would silently become one work (and
 *  both inputs would be deleted), and `artist` is the portrait's. */
export function checkIncoming(names: string[]): void {
  const seen = new Map<string, string>();
  for (const name of names) {
    const slug = slugOf(name);
    if (!slug || slug === 'artist') throw new Error(`images-incoming/${name}: rename it; "${slug}" cannot be a work's name`);
    const other = seen.get(slug);
    if (other) throw new Error(`images-incoming/${other} and ${name} would both become work "${slug}"; rename one`);
    seen.set(slug, name);
  }
}

async function importIncoming(): Promise<void> {
  if (fs.existsSync(INCOMING)) {
    const names = fs.readdirSync(INCOMING).sort().filter((n) => IMAGE_EXT.test(n));
    checkIncoming(names);
    for (const name of names) {
      const src = path.join(INCOMING, name);
      const dest = path.join(WORKS_DIR, `${slugOf(name)}.jpg`);
      await toMaster(src, dest);
      fs.rmSync(src);
      console.log(`imported ${name} -> ${path.relative(ROOT, dest)}`);
    }
    if (!fs.readdirSync(INCOMING).length) fs.rmdirSync(INCOMING);
  }
  if (fs.existsSync(PORTRAIT_IN)) {
    await toMaster(PORTRAIT_IN, PORTRAIT);
    fs.rmSync(PORTRAIT_IN);
    console.log(`imported assets/c1.png -> ${path.relative(ROOT, PORTRAIT)}`);
    const assets = path.dirname(PORTRAIT_IN);
    if (!fs.readdirSync(assets).length) fs.rmdirSync(assets);
  }
}

/** Pulled toward a warm grey, so the loading backdrop never shouts. */
function mutedHex(r: number, g: number, b: number): string {
  const mix = (c: number, to: number) => Math.round(c * 0.55 + to * 0.45);
  const hex = (c: number) => c.toString(16).padStart(2, '0');
  return `#${hex(mix(r, 200))}${hex(mix(g, 194))}${hex(mix(b, 186))}`;
}

/** One derivative file still to be written. */
type Encode = { file: string; bytes: Buffer; width: number; encode: (s: sharp.Sharp) => sharp.Sharp };

const ENCODERS: [string, (s: sharp.Sharp) => sharp.Sharp][] = [
  ['avif', (s) => s.avif({ quality: QUALITY.avif, effort: 6 })],
  ['webp', (s) => s.webp({ quality: QUALITY.webp, effort: 6 })],
  ['jpg', (s) => s.jpeg({ quality: QUALITY.jpeg, mozjpeg: true, progressive: true })],
];

/** A master's manifest entry, the derivative names it needs (`keep`), and
 *  those of them not on disk yet (`todo`; names carry the hash, so an
 *  existing file is current). */
async function derive(
  master: string,
  slug: string,
  widthsWanted: number[],
  keep: Set<string>,
  todo: Encode[],
): Promise<ImageEntry> {
  const bytes = fs.readFileSync(master);
  const meta = await sharp(bytes).metadata();
  const width = meta.width!;
  const height = meta.height!;
  const hash = crypto
    .createHash('sha256')
    .update(bytes)
    .update(JSON.stringify({ SETTINGS_VERSION, QUALITY, widthsWanted }))
    .digest('hex')
    .slice(0, 10);
  // Never upscale; if the master is narrower than the smallest wanted width,
  // its own width is the only one.
  let widths = widthsWanted.filter((w) => w <= width);
  if (!widths.length || (widths[widths.length - 1] < width && width < widthsWanted[widthsWanted.length - 1])) {
    widths = [...widths, width];
  }

  for (const width of widths) {
    for (const [ext, encode] of ENCODERS) {
      const name = derivativeName(slug, width, hash, ext);
      keep.add(name);
      const file = path.join(OUT, name);
      if (!fs.existsSync(file)) todo.push({ file, bytes, width, encode });
    }
  }

  const { dominant } = await sharp(bytes).stats();
  return { width, height, widths, hash, color: mutedHex(dominant.r, dominant.g, dominant.b) };
}

/** An .ico holding PNG images: valid for every browser since IE Vista-era. */
function ico(pngs: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o);
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2);
    dir.writeUInt8(0, o + 3);
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

/** The favicon: a square cut from one of the works, or, with this set to
 *  null, the drawn mark in public/favicon.svg (the first favicon, kept in
 *  design/favicon-v1/). Since 2026-11-08 it is the upper-right poppy of
 *  "Pink Poppies" (003), framed as Klaus chose it: flower and stem together,
 *  which still reads as a flower at 16px where a tighter crop does not.
 *  Coordinates are in the master (originals/works/003.jpg, 2379x3200). */
const FAVICON_CROP: { work: string; left: number; top: number; size: number } | null = {
  work: '003',
  left: 1380,
  top: 220,
  size: 960,
};

async function favicons(): Promise<void> {
  let source: Buffer;
  let density: number | undefined;
  if (FAVICON_CROP) {
    const { work, left, top, size } = FAVICON_CROP;
    // From the metadata-free master, so the icon carries none either.
    source = await sharp(path.join(WORKS_DIR, `${work}.jpg`)).extract({ left, top, width: size, height: size }).toBuffer();
  } else {
    source = fs.readFileSync(path.join(PUBLIC, 'favicon.svg'));
    density = 384;
  }
  // A palette PNG for the larger sizes: a painted texture loses nothing
  // visible at 256 colours and the files shrink about fivefold.
  const png = (px: number) =>
    sharp(source, density ? { density } : {})
      .resize(px, px, { kernel: 'lanczos3' })
      .png(px >= 128 ? { palette: true, quality: 90, effort: 10, compressionLevel: 9 } : { compressionLevel: 9 })
      .toBuffer();
  const small = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(size) })));
  fs.writeFileSync(path.join(PUBLIC, 'favicon.ico'), ico(small));
  fs.writeFileSync(path.join(PUBLIC, 'favicon-32.png'), small.find((s) => s.size === 32)!.data);
  fs.writeFileSync(path.join(PUBLIC, 'apple-touch-icon.png'), await png(180));
  fs.writeFileSync(path.join(PUBLIC, 'icon-192.png'), await png(192));
}

async function main(): Promise<void> {
  await importIncoming();
  fs.mkdirSync(OUT, { recursive: true });

  const manifest: ImageManifest = { works: {}, artist: null };
  const keep = new Set<string>();
  const todo: Encode[] = [];
  const masters = fs.existsSync(WORKS_DIR) ? fs.readdirSync(WORKS_DIR).filter((n) => n.endsWith('.jpg')).sort() : [];
  for (const name of masters) {
    const slug = slugOf(name);
    manifest.works[slug] = await derive(path.join(WORKS_DIR, name), slug, WORK_WIDTHS, keep, todo);
    console.log(`works/${slug}: ${manifest.works[slug].widths.join(', ')}`);
  }
  if (fs.existsSync(PORTRAIT)) {
    manifest.artist = await derive(PORTRAIT, 'artist', PORTRAIT_WIDTHS, keep, todo);
    console.log(`artist: ${manifest.artist.widths.join(', ')}`);
  }

  // The missing files, encoded a few at a time: AVIF at effort 6 is nearly
  // all of the time and uses about one core per file.
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const { file, bytes, width, encode } = todo[next++];
      fs.writeFileSync(file, await encode(sharp(bytes).resize({ width, withoutEnlargement: true })).toBuffer());
      console.log(`wrote ${path.basename(file)}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(os.availableParallelism(), todo.length) }, worker));

  // Everything else in public/img is from an older master, older settings or
  // a picture that is gone.
  for (const name of fs.readdirSync(OUT)) {
    if (!keep.has(name)) fs.rmSync(path.join(OUT, name));
  }

  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  await favicons();
  console.log(`wrote ${path.relative(ROOT, MANIFEST)} and the favicon set`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
