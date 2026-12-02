/* global process, console, fetch, setTimeout, AbortSignal, performance */
// Performance measurements for the dev app. Run: node scripts/perf.mjs [routes|cold|warehouse]
import { execFileSync } from 'node:child_process';

const HOST = process.env.PERF_HOST ?? 'https://dbc-345cc8cc-d9ef.cloud.databricks.com';
const APP = 'it-asset-tracker-dev';
const WAREHOUSE_ID = 'd7bd70479efc60e4';
const ROUTES = ['/api/lakebase/assets', '/api/lakebase/employees'];

const cli = (...args) => execFileSync('databricks', args, { encoding: 'utf8' });
const token = () => JSON.parse(cli('auth', 'token', '--host', HOST)).access_token;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (ms) => (ms / 1000).toFixed(1);

async function timed(url, headers, options = {}) {
  const start = performance.now();
  const res = await fetch(url, {
    ...options,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  return { ms: Math.round(performance.now() - start), status: res.status, ok: res.ok, text };
}

async function api(path, headers, options) {
  const result = await timed(`${HOST}${path}`, headers, options);
  if (!result.ok) throw new Error(`HTTP ${result.status}: ${result.text.slice(0, 300)}`);
  return JSON.parse(result.text);
}

async function appUrl(headers) {
  return (await api(`/api/2.0/apps/${APP}`, headers)).url;
}

async function routes(headers) {
  const url = await appUrl(headers);
  console.log('| Route | First (ms) | Median of next 10 (ms) | Slowest (ms) |');
  console.log('|---|---|---|---|');
  for (const route of ROUTES) {
    const runs = [];
    for (let i = 0; i < 11; i++) {
      const result = await timed(`${url}${route}`, headers);
      if (result.status === 503) throw new Error('App is not running. Start it with: databricks apps start it-asset-tracker-dev');
      if (!result.ok) throw new Error(`${route}: HTTP ${result.status} ${result.text.slice(0, 200)}`);      runs.push(result.ms);
    }
    const [first, ...rest] = runs;
    rest.sort((a, b) => a - b);
    console.log(`| ${route} | ${first} | ${Math.round((rest[4] + rest[5]) / 2)} | ${rest[9]} |`);
  }
}

async function cold(headers) {
  const url = await appUrl(headers);
  console.log('Stopping the dev app...');
  cli('apps', 'stop', APP);
  console.log('Starting it and timing...');
  const start = performance.now();
  cli('apps', 'start', APP);
  console.log(`Start command finished after ${seconds(performance.now() - start)} s`);
  while (performance.now() - start < 600_000) {
    const result = await timed(`${url}${ROUTES[0]}`, headers).catch(() => null);
    if (result?.ok) {
      console.log(`Cold start to first successful response: ${seconds(performance.now() - start)} s`);
      return;
    }
    await sleep(3000);
  }
  throw new Error('No successful response within 10 minutes');
}

async function query(headers) {
  const start = performance.now();
  let result = await api('/api/2.0/sql/statements', { ...headers, 'Content-Type': 'application/json' }, {
    method: 'POST',
    body: JSON.stringify({ warehouse_id: WAREHOUSE_ID, statement: 'SELECT 1', wait_timeout: '50s' }),
  });
  while (['PENDING', 'RUNNING'].includes(result.status.state)) {
    await sleep(1000);
    result = await api(`/api/2.0/sql/statements/${result.statement_id}`, headers);
  }
  if (result.status.state !== 'SUCCEEDED') throw new Error(JSON.stringify(result.status));
  return seconds(performance.now() - start);
}

async function warehouse(headers) {
  console.log('Stopping the SQL warehouse...');
  cli('warehouses', 'stop', WAREHOUSE_ID);
  console.log(`Cold warehouse query: ${await query(headers)} s`);
  console.log(`Warm warehouse query: ${await query(headers)} s`);
}

const modes = { routes, cold, warehouse };
const mode = modes[process.argv[2] ?? 'routes'];
if (!mode) {
  console.error('Use: routes, cold or warehouse');
  process.exit(1);
}
await mode({ Authorization: `Bearer ${token()}` });