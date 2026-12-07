// Tells about the permission errors 
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  } 
}

export const isDenied = (err: unknown) =>
  err instanceof ApiError && (err.status === 401 || err.status === 403);

export const errorText = (err: unknown) =>
  isDenied(err)
    ? "You don't have permission to do this. Contact your administrator."
    : err instanceof TypeError
      ? "Could not reach the server. Check your connection and try again."
      : err instanceof Error
        ? err.message === "Something went wrong"
          ? "Could not complete the action. Refresh to check whether it saved, then try again."
          : err.message
        : "Request failed";

/** Calls the API; throws ApiError with the server's message on failure. */
export async function call<T>(
  method: string,
  url: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(
      res.status,
      data.error ?? `Request failed (${res.status})`,
    );
  }
  return (res.status === 204 ? null : await res.json()) as T;
}