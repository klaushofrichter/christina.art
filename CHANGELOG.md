# Changelog

Versions are **generated at deploy time**, not carried in the sources: a merge
into `production` is tagged `vYYYY.MM.DD.N`, where `N` counts that day's
releases. Nothing needs bumping.

Each release's notes start with the commits since the previous one (each
commit's subject and message), followed by anything written under Unreleased below.
The full history lives on
the [releases page](https://github.com/klaushofrichter/christina.art/releases);
this file is where notes are written *before* a release, not an archive.

<!-- Anything under Unreleased is added to the next release's notes.

     After each release, deploy-production.yml takes the notes it just
     published out of this section on main (scripts/clear-unreleased.sh), so
     nothing needs clearing by hand. If that step warns, clear them yourself:
     scripts/check-changelog.sh fails a PR into production that would publish
     them again.

     Leave the section genuinely empty when there is nothing to say: every
     non-blank line under the heading is published, placeholders included. -->
## [Unreleased]

- Release notes now open with "What changed": every commit since the previous release, its subject in bold and its message below (`scripts/commit-notes.sh`, from kube-setup's repository baseline, requirement 8). They replace the plain list of commit titles; notes written here follow under "Notes".

