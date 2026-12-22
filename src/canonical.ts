import { NextFunction, Request, Response } from 'express';
import { CANONICAL_ORIGIN } from './site';

/** `www.christinaschwarz.art/<anything>` → 301 to the bare name, path and
 *  query kept.
 *
 *  This is the only www redirect there is. The visitor's hostname arrives
 *  intact through the cluster, as Host and as X-Forwarded-Host (measured
 *  2026-11-08); `req.hostname` reads either, the latter through `trust proxy`. */
export function canonicalHost(req: Request, res: Response, next: NextFunction): void {
  // No Host at all (an HTTP/1.0 probe): Express 5 gives undefined, nothing to redirect.
  if (req.hostname?.toLowerCase().startsWith('www.')) {
    res.redirect(301, CANONICAL_ORIGIN + req.originalUrl);
    return;
  }
  next();
}
