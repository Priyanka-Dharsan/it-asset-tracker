# Hardening: sessions 26-27

**Project:** IT Asset Tracker 
**Date:** 7 December 2026
**Branch:** `harden`
**Tested on:** dev app (`it-asset-tracker-dev`)

## 1. Test results

| # | Type | Test | Expected | Actual | Pass/Fail |
|---|---|---|---|---|---|
| 1 | Normal | Assign, then return an asset | Status and holder update | Status and holder updated | Pass |
| 2 | Normal | Add an asset and an employee | Both appear | Both appeared | Pass |
| 3 | Empty | Search `zzz` | No-match message at top right | No-match message shown | Pass |
| 4 | Invalid | Add asset ID `B1` | Rejected with a reason | Rejected | Pass |
| 5 | Invalid | Add an existing asset ID | "already exists" | Rejected as a duplicate | Pass |
| 6 | Invalid | Model containing only spaces | "Model is required" | "Model is required" shown, no row added.` | Pass |
| 7 | Failure | Assign the same asset from two tabs | Second attempt gets an error | Second attempt got an error | Pass |
| 8 | Failure | Network offline, then assign | Readable error, app still usable | "Could not reach the server..." | Pass  |
| 9 | Failure | Network offline, then AI summary in Reports | Readable error | "Could not reach the server" | Pass |


## 2. Least privilege

**Checked:** app permissions in `databricks apps get-permissions`, and data permissions with `SHOW GRANTS` on the catalog, schema, tables and view.

| Identity | Access | Verdict |
|---|---|---|
| Prod app | Warehouse use, AI model query, database connect, read-only on 3 tables and the view | Keep (needed, already narrow) |
| Dev app | Read on the whole schema | **Narrowed** to the same 3 tables and the view; Reports retested: pass |
| CI service principal and owner | Manage the apps | Keep (deploy and manage) |

**Conclusion:** one app had broader access than needed. It was narrowed, and nothing broke.

## 3. Secret scan

- **Tool:** Gitleaks
- **Date:** 7 December 2026
- **Command:** `gitleaks git . --redact -v`
- **Result:** no leaks found
- **`.env` tracked in Git:** no (`git ls-files .env` printed nothing)
- **Repository shallow:** no (`git rev-parse --is-shallow-repository` printed `false`)

## 4. Top 5 issues

| Rank | Issue | Risk | Fix | Retest |
|---|---|---|---|---|
| 1 | Dev app had schema-wide `SELECT` | Reads more data than needed | Table-level grants; schema grant revoked | Dev Reports tabs load: pass |
| 2 | Raw "Failed to fetch" and "Something went wrong" messages | User unsure whether the action saved or what to do | Clearer messages in `client/src/lib/api.ts` | Test 8 shows "Could not reach the server...": pass |
| 3 | Databricks CLI action pinned to `@main` | Pipeline can change without notice | Pinned to `databricks/setup-cli@v1.30.0` | Pull request CI and deploy-dev passed |
| 4 | No smoke test after the prod deploy | Broken prod release goes unnoticed | Added "Smoke test prod" step to `deploy.yml` | Added; first run is on the release candidate (see section 6) |
| 5 | `.env.*` files not ignored | Accidental commit of a secret file | Added `.env.*` and `!.env.example` to `.gitignore` | `git check-ignore -v .env.local` matches the rule |
