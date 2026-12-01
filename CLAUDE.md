# Louder Growth System — notes for Claude

Hebrew RTL sales-coaching web app for Ron Magen (LOUDER). Static site on GitHub Pages + Supabase (project jxglwnqwkzpuwehfacmn, eu-central-1).

- Edit `src/*`, then `python3 build.py` → `index.html`. Never hand-edit `index.html`.
- Data: each table is `id text` + `data jsonb` with generated columns used by RLS (`server/schema.sql`, safe to re-run).
- Roles: admin (email in `admin_emails`, email+password login), manager and rep (anonymous Supabase session bound to a person via `login(biz_code, personal_code)` RPC → `sessions`). Codes live in `codes` / `biz_codes`, never in `people`.
- Frontend Store writes with update-if-known-else-insert (upsert would hit INSERT policies).
- Files: private bucket `files`, path `<bizId>/<kind>/<recordId>/<file>`, access follows the record (`can_see_file`).
- Tests: `test/rls.js` (permissions on a local Postgres), `test/e2e.js` (UI → supabase-js → `test/gateway.js` stand-in), `test/run.js` (preview mode). Run them before every release.
- Ron is non-technical: explain each step briefly in Hebrew (why + what it means in practice).
