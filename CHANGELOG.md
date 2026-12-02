# Changelog

Versions are **generated at deploy time**, not carried in the sources: a merge
into `production` is tagged `vYYYY.MM.DD.N`, where `N` counts that day's
releases. Nothing needs bumping.

Each release's notes are assembled from the commits since the previous one,
preceded by anything written under Unreleased below. The full history lives on
the [releases page](https://github.com/klaushofrichter/christina.art/releases);
this file is where notes are written *before* a release, not an archive.

<!-- Anything under Unreleased is prepended to the next release's notes.

     After each release, deploy-production.yml takes the notes it just
     published out of this section on main (scripts/clear-unreleased.sh), so
     nothing needs clearing by hand. If that step warns, clear them yourself:
     scripts/check-changelog.sh fails a PR into production that would publish
     them again.

     Leave the section genuinely empty when there is nothing to say: every
     non-blank line under the heading is published, placeholders included. -->
## [Unreleased]

- Housekeeping: `npm run images` encodes in parallel (about 3× faster) and sweeps stale pictures in one pass; picture file names are spelled out in one place; CI caches the test browsers.
- Fixes from a code review: a request without a Host header is served instead of failing; the enlarged view stays open when closed and reopened quickly, and a reload no longer leaves a stray history entry; `npm run images` refuses incoming pictures that would overwrite each other or the portrait; content and sheet errors name the file and the right row.

