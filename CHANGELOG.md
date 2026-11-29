# Changelog

Versions are **generated at deploy time**, not carried in the sources: a merge
into `production` is tagged `vYYYY.MM.DD.N`, where `N` counts that day's
releases. Nothing needs bumping.

Each release's notes are assembled from the commits since the previous one,
preceded by anything written under Unreleased below. The full history lives on
the [releases page](https://github.com/klaushofrichter/christina.art/releases);
this file is where notes are written *before* a release, not an archive.

<!-- Anything under Unreleased is prepended to the next release's notes.

     CLEAR THIS AFTER A RELEASE. The release step reads this file and never
     writes it, so entries left here go out again with the next release
     (scripts/check-changelog.sh fails a PR into production that would do so).

     Leave the section genuinely empty when there is nothing to say: every
     non-blank line under the heading is published, placeholders included.

     Currently empty. Last released: v2026.11.12.1. -->
## [Unreleased]

- CI: every job has a timeout (about 3× its longest recent run), so a hang stops instead of running for 6 hours.

- Tests: the check that every picture in the repository is free of EXIF, XMP and
  IPTC (no GPS position, camera or dates) now covers every picture, including the
  icons in `public/` and `design/`, not only `originals/` and `public/img/`.

