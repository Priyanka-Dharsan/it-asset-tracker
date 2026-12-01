# Session 18: Recovery notes

## Project: it-asset-tracker

Break a database query on purpose, detect the failure, and recover through the CI/CD pipeline.

##  Test setup
| Check | File | Uses |
|---|---|---|
| Unit tests (AI rules) | server/routes/ai.test.ts | Fake AI |
| Unit and mock tests (asset rules) | server/routes/assets.routes.test.ts | Fake database |
| Smoke test | scripts/smoke-dev.mjs | Deployed dev app |

CI runs the Vitest tests. The Deploy workflow runs the smoke test after deploying dev.

## Break Query
- File: server/routes/assets.ts
- Route: GET /api/lakebase/employees
- Change: table name app.employees changed to app.employees_broken
- Pull request link: https://github.com/Priyanka-Dharsan/it-asset-tracker/pull/4

##  What happened
| Check | Result (pass/fail) | Run link |
|---|---|---|
| Tests on the pull request | Pass | https://github.com/Priyanka-Dharsan/it-asset-tracker/actions/runs/46588776451 |
| Deployment to dev | Pass | https://github.com/Priyanka-Dharsan/it-asset-tracker/actions/runs/46588856800 |
| Smoke test | Fail | https://github.com/Priyanka-Dharsan/it-asset-tracker/actions/runs/46590502449 |

Error message from the smoke test:

```text
Run node scripts/smoke-dev.mjs
  node scripts/smoke-dev.mjs
  shell: /usr/bin/bash -e {0}
  env:
    DATABRICKS_HOST: https://dbc-345cc8cc-d9ef.cloud.databricks.com
    DATABRICKS_CLIENT_ID: *********
    DATABRICKS_CLIENT_SECRET: ***
OK /api/lakebase/assets: 9 rows
Attempt 1/6 failed: HTTP 500 from https://it-asset-tracker-dev-7474644567946385.aws.databricksapps.com/api/lakebase/employees: {"error":"Something went wrong"}
OK /api/lakebase/assets  : 9 rows
Attempt 2/6 failed: HTTP 500 from https://it-asset-tracker-dev-7474644567946385.aws.databricksapps.com/api/lakebase/employees: {"error":"Something went wrong"}
OK /api/lakebase/assets: 9 rows
Attempt 3/6 failed: HTTP 500 from https://it-asset-tracker-dev-7474644567946385.aws.databricksapps.com/api/lakebase/employees: {"error":"Something went wrong"}
OK /api/lakebase/assets: 9 rows
Attempt 4/6 failed: HTTP 500 from https://it-asset-tracker-dev-7474644567946385.aws.databricksapps.com/api/lakebase/employees: {"error":"Something went wrong"}
OK /api/lakebase/assets: 9 rows
Attempt 5/6 failed: HTTP 500 from https://it-asset-tracker-dev-7474644567946385.aws.databricksapps.com/api/lakebase/employees: {"error":"Something went wrong"}
OK /api/lakebase/assets: 9 rows
Attempt 6/6 failed: HTTP 500 from https://it-asset-tracker-dev-7474644567946385.aws.databricksapps.com/api/lakebase/employees: {"error":"Something went wrong"}
Error: Process completed with exit code 1
```

## Cause
The query referred to a table named app.employees_broken instead of app.employees.

## Recovery
1. Opened the merged pull request on GitHub.
2. Used Revert to create a new pull request.
3. Merged the revert pull request.

- Revert pull request link: https://github.com/Priyanka-Dharsan/it-asset-tracker/pull/5
- Tests after the revert: https://github.com/Priyanka-Dharsan/it-asset-tracker/actions/runs/46592621071
- Smoke test after the revert: https://github.com/Priyanka-Dharsan/it-asset-tracker/actions/runs/46593037960

##  Lessons learned
- Mocked tests check code rules, but a fake database cannot tell that a table name is wrong.
- A smoke test against the real dev app is needed to check the live query.
- Reverting through a pull request restores the code, runs the checks again and keeps a record in Git.
- Possible improvement: run a database query check before merging to main.