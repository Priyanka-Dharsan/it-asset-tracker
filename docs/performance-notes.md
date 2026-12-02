# Session 19: Before and after performance notes

Project: it-asset-tracker (dev)
Date: 2026-12-02
Plan: Databricks Free Edition (apps auto-stop after 24 h; one 2X-Small SQL warehouse; Lakebase scale to zero fixed at 5 minutes)

## 1. Changes made
- Structured JSON logs for the Lakebase routes (`server/logger.ts`): one line per request with method, path, status and time in ms, plus one line per cache lookup.
- 30-second in-memory cache for the assets and employees reads (`server/cache.ts`). The cache is cleared after every successful create, update, delete, assign or return.
- Result limit on both reads: 100 rows by default, 500 maximum (`?limit=`).
- 5 new unit tests for the cache. All 18 tests pass, and lint and type checks are clean.

## 2. Response times

How the numbers are measured:
- Table below: measured on my PC with `node scripts/perf.mjs routes` (11 requests per route). It includes network travel to Databricks.
- Server-side time: the `ms` value in the app logs. It is measured inside the app from the moment a request arrives to the moment the answer is ready, so it excludes network travel.

| Route | Measure | Before (ms) | After (ms) |
|---|---|---|---|
| /api/lakebase/assets | First request | 1107 | 1819 |
| /api/lakebase/assets | Median of next 10 | 304 | 310 |
| /api/lakebase/assets | Slowest | 1694 | 1131 |
| /api/lakebase/employees | First request | 306 | 304 |
| /api/lakebase/employees | Median of next 10 | 306 | 308 |
| /api/lakebase/employees | Slowest | 310 | 410 |

A second run before the change gave 1674 / 381 / 1697 for assets and 257 / 300 / 316 for employees, so differences of about 100 ms between runs are normal noise.

Server-side time (from the app logs):

| Case | Server time (ms) |
|---|---|
| Cache miss (this is what every request cost before the cache) | assets 76 to 94, employees 4 to 5 |
| Cache hit (after the cache) | 0 to 1 |

## 3. Cold start

| Measurement | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| App stop and start, before the change (s) | 197.8 | 174.7 | 171.1 |
| App stop and start, after the change (s) | 164.9 | 194.6 | 183.7 |
| SQL warehouse, cold query, before (s) | 4.5 | 5.0 | 4.6 |
| SQL warehouse, cold query, after (s) | 4.3 | 5.5 | 4.1 |
| SQL warehouse, warm query, before (s) | 1.0 | 1.0 | 0.9 |
| SQL warehouse, warm query, after (s) | 0.9 | 0.9 | 0.9 |
| First app request after the app was restarted (ms) | 2308 (app: 76) | not repeated | not repeated |

Method: Free Edition has no scale-to-zero setting for this app, so the app was stopped and started manually to create a cold start. The average app start was about 181 s both before and after, so the code change did not affect it.

Lakebase scale to zero on the dev branch: fixed at 5 minutes of inactivity on Free Edition (not configurable). After more than an hour of idle time the compute still showed Active, so the running app's open connections appear to keep it awake. After the app was stopped and restarted, the first assets request took 2308 ms from my PC, but the app log shows only 76 ms inside the app (against 4 to 7 ms for a normal cache miss). So any database wake-up cost at most about 70 ms. The rest was network and gateway time.

## 4. Warehouse sizing
- Size: 2X-Small
- Auto stop (minutes): 10
- Maximum clusters: 1 (minimum 1, serverless, Photon enabled)
- Decision and reason: Kept 2X-Small, the only size Free Edition allows. A cold query took about 4.6 s against about 1 s warm, so the 10-minute auto-stop costs little. The app's asset and employee reads use Lakebase, not the warehouse, so a warehouse cold start does not affect them.

## 5. Logs
- One request log line:
```json
{"time":"2026-12-02T10:00:07.628Z","level":"info","event":"request","method":"GET","path":"/api/lakebase/assets","status":200,"ms":1}
```
- One cache miss line and one cache hit line:
```json
{"time":"2026-12-02T10:00:03.532Z","level":"info","event":"cache","key":"assets","limit":100,"hit":false,"rows":9}
{"time":"2026-12-02T10:00:07.627Z","level":"info","event":"cache","key":"assets","limit":100,"hit":true,"rows":9}
```
- Errors found: none in the application logs. The 502 and 503 responses I saw came from calling the app while it was stopped or still starting.
- Result limit check: 
```json 
?limit=2 returned 
[
{"employee_id":"E001","full_name":"Asha Rao","department":"Finance"},{"employee_id":"E005","full_name":"Divya Nair","department":"IT"}
] 
``` 
```json 
?limit=1000 returned 
{"error":"Too big: expected number to be <=500"} 
```

## 6. Conclusion
- What became faster, and by how much: repeat reads are answered inside the app in about 0 to 1 ms instead of 4 to 94 ms, and the database is not queried for them.
- What did not change: the time measured from my PC stayed about 300 ms, because it is dominated by network travel. App cold start (about 3 minutes) and warehouse cold start (about 4.6 s) were also unchanged.
- Trade-off: cached data can be up to 30 seconds old if the database is changed outside the app.