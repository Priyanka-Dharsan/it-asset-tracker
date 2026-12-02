// Structured logging: one JSON object per line, so logs are easy to search.
// Never pass passwords, tokens, emails or request bodies in "fields".
export function log(
  level: 'info' | 'error',
  event: string,
  fields: Record<string, unknown> = {},
): void {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}