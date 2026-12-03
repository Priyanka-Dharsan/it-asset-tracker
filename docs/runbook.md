# Runbook: it-asset-tracker

## 1. What runs
| Item | Name | Status / notes |
|---|---|---|
| Dev app | it-asset-tracker-dev | STOPPED on 2026-12-03 |
| Prod app | it-asset-tracker | STOPPED on 2026-12-03; start it before a demo |
| Other app | my-streamlit-app | STOPPED. taxi-explorer was deleted (it only appears in usage history) |
| SQL warehouse | d7bd70479efc60e4 | 2X-Small, auto-stop after 10 min |
| Database | Lakebase it-assets-db | scale to zero after 5 min |
| Pipeline | GitHub Actions | dev on merge to main, prod on a `v*` tag |

## 2. Which kind of app, and why
| | Scale-to-zero (App Spaces) | Dedicated-instance (ours) |
|---|---|---|
| Runs | Switches off after about 30 min idle, wakes on the next request | Always on while started |
| Wake-up | Short cold start (reported about 10 s) | None while running; about 3 min from stopped (our tests) |
| Cost | No charge in Beta; later pricing unpublished | Per hour while running (Medium reported at 0.5 DBU/hour) |
| Instances | 0 or 1 | 1 to 5 |
| Memory and disk | Lost on scale-down, so keep data in Lakebase | Normal |
| Built with | Genie App Builder (Beta) | Code (our AppKit app) |

- Use scale-to-zero for rarely used internal tools where a short wait is fine.
- Use dedicated-instance for steady traffic, instant answers or several instances.
- Decision: keep dev and prod as dedicated-instance, because they are code-first and existing apps cannot be converted. Stop dev whenever it is not being tested.
- App Spaces is not visible in this Free Edition workspace, so scale-to-zero could not be tested here. The comparison comes from documentation and third-party articles, not my own test.

## 3. Cost check (system tables)
- Source: `system.billing.usage` where `billing_origin_product = 'APPS'`. This works on Free Edition. The unit is DBU, not dollars, and Free Edition is not charged.
- Totals 2 Nov to 2 Dec 2026: it-asset-tracker-dev 6.39 DBU (53%), my-streamlit-app 2.22, it-asset-tracker (prod) 2.04, taxi-explorer 1.44. Total 12.09 DBU.
- Highest days: dev 3.27 DBU on 1 Dec and 2.28 DBU on 2 Dec, from testing and restarts. No app ran 24 h a day.
- Finding: dev is the largest user, so it is stopped whenever it is not in use.
- Rough estimate: at a reported 0.5 DBU/hour for a Medium app, 1 DBU is about 2 hours of running time.
- Weekly check: run the usage query again and look for any app with unexpected usage.

## 4. Stop idle apps
1. `databricks apps stop <name>`
2. Verify: `databricks apps get <name>` shows compute_status STOPPED.
3. Rule: stop dev when not testing. Warn users before stopping prod.
- Status on 2026-12-03: all three apps were already STOPPED, so nothing needed stopping. Free Edition stops apps after 24 h, so prod must be started again before a demo.

## 5. Start or recover
1. `databricks apps start <name>` (about 107 to 140 s).
2. The app answers after about 3 minutes in total (our tests: 165 to 197 s).
3. A 502 or 503 error means the app is not ready yet. Wait and retry.
4. "cannot configure default credentials": run `set DATABRICKS_CONFIG_PROFILE=freeedition`.
- Warehouse cold start about 4.6 s. The database wake-up cost was negligible in our tests.

## 6. Limits to remember
- Free Edition: 3 apps (all used), one 2X-Small warehouse, one Lakebase project, apps stop after 24 h.
- Logs disappear when an app stops, so copy them first.