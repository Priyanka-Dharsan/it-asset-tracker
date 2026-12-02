// A small in-memory cache for safe reads.
export function createCache(ttlMs: number, now: () => number = Date.now) {
  const store = new Map<string, { value: unknown; expires: number }>();
  let version = 0;

  return {
    async get<T>(key: string, load: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
      const found = store.get(key);
      if (found && found.expires > now()) return { value: found.value as T, hit: true };

      const startVersion = version;
      const value = await load(); // errors are thrown and never cached
      // Do not save the result if data changed while we were reading it.
      if (version === startVersion) store.set(key, { value, expires: now() + ttlMs });
      return { value, hit: false };
    },
    clear(): void {
      version += 1;
      store.clear();
    },
  };
}