# Security audit fixes — 2026-11-29

An in-progress assignment could reveal common-bank answers through instant checks or a parallel official practice attempt. Duplicate search also indexed private questions belonging to other teachers. This change enforces question embargoes at check/start/retake and result boundaries, filters duplicate candidates by owner/scope before ranking, validates MIME and Origin strictly, and treats malformed imports as client errors.

Open assignments protect targeted students before they enter the room. A practice attempt opened earlier cannot expose overlapping answers, per-question grading, aggregate results, mastery evidence or mistakes during the embargo. Access resumes under the existing assignment release policy. Historical knowledge already viewed before an exam cannot be revoked; use private, previously unreleased questions for confidential assessments.

Instant checks keep a SQLite receipt per student, question and Vietnamese calendar day. Retries (including the alternative endpoint and after reopening the database) return the original result without adding XP/activity/evidence again. A bank question can count again on a later day. Receipts expire after seven days; generated questions retain their existing lifetime.

Dependencies are locked. Vite 7.3.8, React plugin 5.2.0 and KaTeX 0.18.2 remove the audit advisories. Compute Engine is pinned to 0.55.6, which supports the documented Node 22 runtime; the previous 0.192.0 package declared Node >=26.13.0. Math-equivalence, formula, generation and export regressions are included in validation. Run `npm ci` on deployment. Application scripts load `.env` when present; these files are ignored by git.

`trustProxy` defaults to false. Set `"trustProxy": true` in `config.local.json` only behind a trusted reverse proxy that overwrites `X-Forwarded-Host`; otherwise Origin is compared against Host. LAN address enumeration is optional and failure no longer prevents startup or metadata responses.

## Validation

- Added regression coverage for cross-owner duplicate queries, MCQ/TF/short answer embargoes, both instant aliases, parallel/pre-existing practice, release, targeted students, replay concurrency, durable receipts, MIME/Origin and corrupt uploads.
- Existing progress/catalog/notebook fixtures explicitly use released historical assessments; security assertions were retained.
- CI uses `npm ci` and includes the new regression file.
- Word MathType OLE, missing EMF/WMF images and scanned PDFs remain import limitations. They are not silently converted or given guessed answers. Valid DOCX/Office Math and text PDF imports retain their existing path.
- Legacy tests for retired roles/setup/family APIs remain outside this fix; this does not claim the entire historical `npm test` suite is green.
