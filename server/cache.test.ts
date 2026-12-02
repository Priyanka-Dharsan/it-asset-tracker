import { describe, expect, it, vi } from "vitest";
import { createCache } from "./cache";

describe("cache", () => {
  it("reuses a saved value", async () => {
    const cache = createCache(1000);
    const load = vi.fn().mockResolvedValue("data");

    await cache.get("k", load);
    const second = await cache.get("k", load);

    expect(second).toEqual({ value: "data", hit: true });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("reads again after the time limit", async () => {
    let time = 0;
    const cache = createCache(1000, () => time);
    const load = vi.fn().mockResolvedValue("data");

    await cache.get("k", load);
    time = 1001;
    await cache.get("k", load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("reads again after clear", async () => {
    const cache = createCache(1000);
    const load = vi.fn().mockResolvedValue("data");

    await cache.get("k", load);
    cache.clear();
    await cache.get("k", load);

    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not save a read that overlaps a change", async () => {
    const cache = createCache(1000);

    await cache.get("k", () => {
      cache.clear();
      return Promise.resolve("old");
    });
    const next = await cache.get("k", () => Promise.resolve("new"));

    expect(next).toEqual({ value: "new", hit: false });
  });

  it("does not cache errors", async () => {
    const cache = createCache(1000);

    await expect(
      cache.get("k", () => Promise.reject(new Error("down"))),
    ).rejects.toThrow("down");
    const next = await cache.get("k", () => Promise.resolve("ok"));

    expect(next.hit).toBe(false);
  });
});