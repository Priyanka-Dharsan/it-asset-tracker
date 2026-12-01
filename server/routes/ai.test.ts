import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { setupAiRoutes } from "./ai";

type Handler = (req: Request, res: Response) => Promise<void>;

const rows = [{ asset_id: "A001", status: "Assigned" }];

// Run the AI route using a fake app and a fake AI.
async function ask(body: unknown, invoke = vi.fn()) {
  let handler: Handler | undefined;
  setupAiRoutes({
    server: {
      extend: (fn: (app: unknown) => void) =>
        fn({
          post: (_path: string, h: Handler) => {
            handler = h;
          },
        }),
    },
    serving: () => ({ invoke }),
  });

  // The fake response remembers what the app sent back.
  const out = { status: 200, body: undefined as unknown, invoke };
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
  await handler?.({ body } as Request, res as unknown as Response);
  return out;
}

describe("AI summary", () => {
  it("rejects an empty list", async () => {
    const out = await ask({ rows: [] });

    expect(out.status).toBe(400);
    expect(out.invoke).not.toHaveBeenCalled();
  });

  it("rejects more than 50 rows", async () => {
    const out = await ask({ rows: Array(51).fill(rows[0]) });

    expect(out.status).toBe(400);
  });

  it("returns the AI summary", async () => {
    const ai = vi.fn().mockResolvedValue({
      ok: true,
      data: { choices: [{ message: { content: " One laptop. " } }] },
    });

    const out = await ask({ rows }, ai);

    expect(out.body).toEqual({ summary: "One laptop." });
  });

  it("returns 502 when the AI fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ai = vi.fn().mockRejectedValue(new Error("boom"));

    const out = await ask({ rows }, ai);

    expect(out.status).toBe(502);
  });
});