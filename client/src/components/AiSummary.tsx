
import { useState } from 'react';

type SummaryResponse = {
  error?: unknown;
  summary?: unknown;
  message?: unknown;
};

function isRecord(value: unknown): value is SummaryResponse {
  return typeof value === 'object' && value !== null;
}

export function AiSummary({ rows }: { rows: unknown[] }) {
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function ask() {
    setLoading(true);
    setError(null);
    setSummary(null);

    try {
      const response = await fetch('/api/ai/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows }),
      });

      const result: unknown = await response.json();
      const data = isRecord(result) ? result : {};

      if (!response.ok) {
        setError(
          typeof data.error === 'string'
            ? data.error
            : 'Something went wrong.',
        );
      } else if (typeof data.summary === 'string' && data.summary) {
        setSummary(data.summary);
      } else {
        setError(
          typeof data.message === 'string'
            ? data.message
            : 'No answer returned.',
        );
      }
    } catch {
      setError('Could not reach the server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ marginTop: 16 }}>
      <button onClick={() => void ask()} disabled={loading || rows.length === 0}>
        {loading ? 'Thinking…' : 'AI summary'}
      </button>
      {summary && <p>{summary}</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
    </div>
  );
}
