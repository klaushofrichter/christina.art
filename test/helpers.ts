/** Every URL the markup names: href, src and each srcset candidate. */
export function pageUrls(html: string): string[] {
  const out = [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
  for (const m of html.matchAll(/\ssrcset="([^"]*)"/g)) {
    out.push(...m[1].split(',').map((c) => c.trim().split(/\s+/)[0]));
  }
  return out;
}
