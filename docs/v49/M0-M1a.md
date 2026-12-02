# V49 M0 / M1a — baseline and verified local snapshots

- Approved base: 547c8b96eb064d2ff26fa38810bc5ed7a7459134; existing successful CI: https://github.com/quangvinh05072007-rgb/H-c-t-p/actions/runs/46556429059.
- main advanced to 7f039c29a8d6808a02e17c9dca8a75f9018635cb (login/logo only); no main write or merge.
- Runtime remains Node.js + SQLite. No schema change.
- V47 inspiration: storage/backup41.py verifies backup before use; do not port SQLAlchemy or logical format.
- Existing backup names had minute granularity, making repeat same-minute snapshots collide. New names include full timestamp and UUID; SQLite VACUUM INTO, quick_check, file fsync, atomic rename and retention after successful publication.
- Local isolated Node 22.16.0 test: 3/3 passed on a real SQLite WAL fixture. Full application CI must run on this branch before accepting M1a. No assertion of crash-proof storage (directory fsync/off-site backup not implemented), Windows acceptance or 1500-student readiness.
- Backup contains private data and sessions; store outside public web roots with OS ACLs. Restore remains offline only. No production data was used.
- Next gate: full CI and review of restore safety, concurrency, limits and benchmark. No new cache or index until measured.
