/* global process, console, fetch, URLSearchParams, Buffer, setTimeout, AbortSignal */
// Smoke test: sign in as the service principal and read from the deployed dev app.
const {
  DATABRICKS_HOST,
  DATABRICKS_CLIENT_ID,
  DATABRICKS_CLIENT_SECRET,
  APP_NAME = 'it-asset-tracker-dev',
  ATTEMPTS = '6',
  WAIT_MS = '15000',
} = process.env;

const ROUTES = ['/api/lakebase/assets', '/api/lakebase/employees'];

async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    redirect: 'manual',
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function smoke() {
  const host = DATABRICKS_HOST.replace(/\/$/, '');
  const basic = Buffer.from(`${DATABRICKS_CLIENT_ID}:${DATABRICKS_CLIENT_SECRET}`).toString('base64');
  const { access_token: token } = await request(`${host}/oidc/v1/token`, {  //temp sign-in token for robot (SP ID)
    method: 'POST',
    headers: { Authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'all-apis' }),
  });
  const headers = { Authorization: `Bearer ${token}` };
  const app = await request(`${host}/api/2.0/apps/${APP_NAME}`, { headers });

  for (const route of ROUTES) {
    const data = await request(`${app.url}${route}`, { headers });
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error(`${route} returned no rows`);
    }
    console.log(`OK ${route}: ${data.length} rows`);
  }
}

for (let i = 1; i <= Number(ATTEMPTS); i++) {
  try {
    await smoke();
    console.log(`Smoke test passed: ${APP_NAME}`);
    process.exit(0);
  } catch (error) {
    console.error(`Attempt ${i}/${ATTEMPTS} failed: ${error.message}`);
    if (i < Number(ATTEMPTS)) await new Promise((r) => setTimeout(r, Number(WAIT_MS)));
  }
}
process.exit(1);