import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupAiRoutes } from "./ai";

type Handler = (req: Request, res: Response) => Promise<void>;

const rows = [{ asset: "Laptop", status: "In use" }];

const reply = (content: unknown) => ({
  ok: true,
  data: { choices: [{ message: { content } }] },
});

// Register the route on a fake app, with a fake AI endpoint.
function setup(invoke = vi.fn().mockResolvedValue(reply("Summary."))) {
  let path = "";
  let handler: Handler | undefined;

  setupAiRoutes({
    server: {
      extend: (fn: (app: unknown) => void) =>
        fn({
          post: (p: string, h: Handler) => {
            path = p;
            handler = h;
          },
        }),
    },
    serving: () => ({ invoke }),
  });

  async function call(body: unknown) {
    const out = { status: 200, body: undefined as unknown };
    const res = {
      status(code: number) {
        out.status = code;
        return res;
      },
      json(payload: unknown) {
        out.body = payload;
        return res;
      },
    };
    if (!handler) throw new Error("Route was not registered");
    await handler({ body } as Request, res as unknown as Response);
    return out;
  }

  return { path, call, invoke };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("route", () => {
  it("is registered at /api/ai/summary", () => {
    expect(setup().path).toBe("/api/ai/summary");
  });
});

describe("input rules", () => {
  it.each([
    ["no body", undefined],
    ["no rows", {}],
    ["rows that are not a list", { rows: "laptop" }],
    ["an empty list", { rows: [] }],
    ["51 rows", { rows: Array(51).fill(rows[0]) }],
  ])("rejects %s", async (_name, body) => {
    const { call, invoke } = setup();

    const out = await call(body);

    expect(out.status).toBe(400);
    expect(out.body).toEqual({ error: "Send between 1 and 50 rows of data." });
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each([1, 50])("accepts %i row(s)", async (count) => {
    const { call } = setup();

    const out = await call({ rows: Array(count).fill(rows[0]) });

    expect(out.status).toBe(200);
  });
});

describe("question sent to the AI", () => {
  it("includes the rules, the data and the token limit", async () => {
    const { call, invoke } = setup();

    await call({ rows });

    expect(invoke).toHaveBeenCalledExactlyOnceWith({
      max_tokens: 300,
      messages: [
        {
          role: "system",
          content: expect.stringContaining("Do not invent numbers") as string,
        },
        {
          role: "user",
          content: `IT asset data (JSON):\n${JSON.stringify(rows)}`,
        },
      ],
    });
  });
});

describe("AI reply", () => {
  it.each([
    ["wrapped text", reply("  Two laptops.  ")],
    ["unwrapped text", { choices: [{ message: { content: "Two laptops." } }] }],
    [
      "text in parts",
      reply([{ text: "Two " }, { type: "x" }, { text: "laptops." }]),
    ],
  ])("reads %s", async (_name, result) => {
    const { call } = setup(vi.fn().mockResolvedValue(result));

    const out = await call({ rows });

    expect(out.body).toEqual({ summary: "Two laptops." });
  });

  it.each([
    ["nothing", null],
    ["no choices", { ok: true, data: { choices: [] } }],
    ["blank text", reply("   ")],
    ["a number", reply(42)],
  ])("handles %s as no answer", async (_name, result) => {
    const { call } = setup(vi.fn().mockResolvedValue(result));

    const out = await call({ rows });

    expect(out.body).toEqual({
      summary: null,
      message: "The AI returned no answer. Try again.",
    });
  });
});

describe("failures", () => {
  const unavailable = { error: "The AI is unavailable right now." };
  const tooSlow = { error: "The AI took too long. Please try again." };

  it("returns 502 when the endpoint reports an error", async () => {
    const { call } = setup(vi.fn().mockResolvedValue({ ok: false }));

    expect(await call({ rows })).toEqual({ status: 502, body: unavailable });
  });

  it("returns 502 when the call fails", async () => {
    const { call } = setup(vi.fn().mockRejectedValue(new Error("boom")));

    expect(await call({ rows })).toEqual({ status: 502, body: unavailable });
  });

  it("returns 504 when the call reports a timeout", async () => {
    const { call } = setup(
      vi.fn().mockRejectedValue(new Error("Request timed out")),
    );

    expect(await call({ rows })).toEqual({ status: 504, body: tooSlow });
  });

  it("returns 504 after 30 seconds without a reply", async () => {
    vi.useFakeTimers();
    const never = new Promise<unknown>(() => undefined);
    const { call } = setup(vi.fn().mockReturnValue(never));

    const pending = call({ rows });
    await vi.advanceTimersByTimeAsync(30_000);

    expect(await pending).toEqual({ status: 504, body: tooSlow });
  });
});