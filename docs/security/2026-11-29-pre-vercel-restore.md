# Restore pre-Vercel baseline with authentication repair

The application owner requested restoring the release immediately before the Vercel connection attempt, while retaining the tested authentication repair.

- Baseline: PR #20, `2982ee68df0d4b946eef72229d574b463a3b364d`.
- Previous main is retained at `backup/before-pre-vercel-restore-20261129` (`f002fab15a5c16cfc907bc8ff97b03212a425919`). This is a forward restoration commit, not a forced history rewrite.
- Restore the baseline's complete source, dependency lockfile, security fixes, exam import pipeline, original-document ownership and frontend.
- Keep the same-origin Fetch Metadata fix for host-rewriting proxies; foreign/opaque origins remain blocked. The general Origin/Host fallback remains available to legacy clients. Keep intelligible non-JSON proxy errors and reject HTML masquerading as successful API data. No public endpoint accepts administrator self-registration.
- Teachers can register and use the application immediately, without invitation codes, as requested. HttpOnly cookies restore login after reload; no password/account reset is performed.
- The browser smoke now exercises the restored teacher workspace and scanned-PDF import/draft workflow through an internal-Host proxy. It also exercises mobile teacher registration, reload, logout and subsequent login/reload.

No live database, user uploads or external hosting configuration is changed by this source restoration. Vercel publication remains paused. Source restoration alone does not deploy or restart any running instance.

Verification uses the baseline's active CI suite (with the additional proxy regression), six API response/transport cases included in the frontend suite, typecheck, production build, browser smoke and dependency audit. Historical tests outside that CI suite are not claimed to pass. The screenshot's exact running URL remains unknown; the source proxy scenario is reproduced and tested rather than attributed to an unobserved external gateway.
