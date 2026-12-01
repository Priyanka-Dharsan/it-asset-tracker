import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupAssetRoutes } from "./assets";

type Handler = (req: Request, res: Response) => Promise<void>;
type Result = { rows: Record<string, unknown>[] };

const rows = (...list: Record<string, unknown>[]): Result => ({ rows: list });
const dbError = (code?: string) =>
  Object.assign(new Error("db failed"), { code });

// A fake Lakebase: no real database is used.
async function setup(assetCount = 7) {
  const routes = new Map<string, Handler>();
  const add = (method: string) => (path: string, handler: Handler) => {
    routes.set(`${method} ${path}`, handler);
  };

  const query = vi.fn<(text: string, params?: unknown[]) => Promise<Result>>();
  query.mockImplementation((text) =>
    Promise.resolve(
      text.includes("COUNT(*)") ? rows({ n: assetCount }) : rows(),
    ),
  );
  const tx = {
    query: vi.fn<(text: string, params?: unknown[]) => Promise<Result>>(),
    release: vi.fn(),
  };
  tx.query.mockResolvedValue(rows());
  const connect = vi.fn().mockResolvedValue(tx);

  const appkit = {
    lakebase: { query, pool: { connect } },
    server: {
      extend: (fn: (app: unknown) => void) =>
        fn({
          get: add("GET"),
          post: add("POST"),
          patch: add("PATCH"),
          delete: add("DELETE"),
        }),
    },
  };

  const start = () =>
    setupAssetRoutes(
      appkit as unknown as Parameters<typeof setupAssetRoutes>[0],
    );
  await start();
  const setupCalls = query.mock.calls.map(([text]) => text);
  query.mockClear();

  async function call(
    route: string,
    options: { body?: unknown; id?: string; email?: string } = {},
  ) {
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
      send() {
        return res;
      },
    };
    const req = {
      body: options.body,
      params: { id: options.id },
      header: () => options.email,
    };
    const handler = routes.get(route);
    if (!handler) throw new Error(`Missing route ${route}`);
    await handler(req as unknown as Request, res as unknown as Response);
    return out;
  }

  // Answers for the queries inside a transaction, in order (BEGIN comes first).
  function txAnswers(...answers: Result[]) {
    tx.query.mockResolvedValueOnce(rows());
    for (const answer of answers) tx.query.mockResolvedValueOnce(answer);
  }

  const txSql = () => tx.query.mock.calls.map(([text]) => text);

  return {
    routes,
    query,
    tx,
    connect,
    setupCalls,
    call,
    txAnswers,
    txSql,
    start,
  };
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("startup", () => {
  it("loads sample data into an empty table", async () => {
    const { setupCalls } = await setup(0);
    expect(setupCalls.some((s) => s.includes("INSERT INTO app.assets"))).toBe(
      true,
    );
  });

  it("does not load sample data when rows exist", async () => {
    const { setupCalls } = await setup(7);
    expect(setupCalls.some((s) => s.includes("INSERT INTO"))).toBe(false);
  });

  it("still registers routes if setup fails", async () => {
    const t = await setup();
    t.routes.clear();
    t.query.mockRejectedValueOnce(dbError());

    await t.start();

    expect(t.routes.size).toBe(7);
    expect(console.warn).toHaveBeenCalled();
  });
});

describe("reading", () => {
  it.each(["GET /api/lakebase/assets", "GET /api/lakebase/employees"])(
    "%s returns the database rows",
    async (route) => {
      const t = await setup();
      t.query.mockResolvedValueOnce(rows({ id: "X" }));

      expect(await t.call(route)).toEqual({ status: 200, body: [{ id: "X" }] });
    },
  );

  it("hides database errors behind a 500", async () => {
    const t = await setup();
    t.query.mockRejectedValueOnce(dbError());

    expect(await t.call("GET /api/lakebase/assets")).toEqual({
      status: 500,
      body: { error: "Something went wrong" },
    });
  });
});

describe("create asset", () => {
  const route = "POST /api/lakebase/assets";
  const body = { asset_id: "A008", asset_type: "Laptop", model: "Dell" };

  it("saves a valid asset", async () => {
    const t = await setup();
    t.query.mockResolvedValueOnce(rows(body));

    const out = await t.call(route, { body });

    expect(out).toEqual({ status: 201, body });
    expect(t.query.mock.calls[0]?.[1]).toEqual([
      "A008",
      "Laptop",
      "Dell",
      null,
      null,
    ]);
  });

  it.each([
    ["a bad id", { asset_id: "B1" }],
    ["an unknown type", { asset_type: "Tablet" }],
    ["a blank model", { model: "  " }],
    ["a bad date", { warranty_end: "31-12-2026" }],
  ])("rejects %s without touching the database", async (_name, change) => {
    const t = await setup();

    const out = await t.call(route, { body: { ...body, ...change } });

    expect(out.status).toBe(400);
    expect(t.query).not.toHaveBeenCalled();
  });

  it("returns 409 for a duplicate id", async () => {
    const t = await setup();
    t.query.mockRejectedValueOnce(dbError("23505"));

    expect(await t.call(route, { body })).toEqual({
      status: 409,
      body: { error: "Asset A008 already exists" },
    });
  });
});

describe("update asset", () => {
  const route = "PATCH /api/lakebase/assets/:id";

  it("updates only the supplied fields, using parameters", async () => {
    const t = await setup();
    t.query.mockResolvedValueOnce(rows({ asset_id: "A004" }));

    const out = await t.call(route, { id: "A004", body: { status: "Repair" } });

    expect(out.status).toBe(200);
    expect(t.query.mock.calls[0]?.[0]).toContain("SET status = $1");
    expect(t.query.mock.calls[0]?.[1]).toEqual(["Repair", "A004"]);
  });

  it.each([
    ["nothing to change", {}],
    ["setting status to Assigned", { status: "Assigned" }],
  ])("rejects %s", async (_name, body) => {
    const t = await setup();

    expect((await t.call(route, { id: "A004", body })).status).toBe(400);
    expect(t.query).not.toHaveBeenCalled();
  });

  it("returns 409 when no row can be updated", async () => {
    const t = await setup();

    const out = await t.call(route, { id: "A001", body: { model: "New" } });

    expect(out.status).toBe(409);
  });
});

describe("delete asset", () => {
  const route = "DELETE /api/lakebase/assets/:id";

  it("returns 204 after deleting", async () => {
    const t = await setup();
    t.query.mockResolvedValueOnce(rows({ asset_id: "A004" }));

    expect((await t.call(route, { id: "A004" })).status).toBe(204);
  });

  it("returns 409 when nothing was deleted", async () => {
    const t = await setup();

    expect((await t.call(route, { id: "A001" })).status).toBe(409);
  });

  it("protects assets that have history", async () => {
    const t = await setup();
    t.query.mockRejectedValueOnce(dbError("23503"));

    expect(await t.call(route, { id: "A006" })).toEqual({
      status: 409,
      body: {
        error: "This asset has assignment history. Set it to Retired instead.",
      },
    });
  });
});

describe("assign asset", () => {
  const route = "POST /api/lakebase/assignments";
  const body = { asset_id: "A004", employee_id: "E001" };
  const available = rows({ status: "Available" });
  const active = rows({ is_active: true });

  it("saves both changes and commits", async () => {
    const t = await setup();
    t.txAnswers(available, active, rows({ assignment_id: 9 }));

    const out = await t.call(route, { body, email: "a@example.com" });

    expect(out).toEqual({ status: 201, body: { assignment_id: 9 } });
    expect(t.tx.query.mock.calls[3]?.[1]).toEqual([
      "A004",
      "E001",
      null,
      "a@example.com",
    ]);
    expect(t.txSql().slice(-2)[0]).toContain("UPDATE app.assets");
    expect(t.txSql().slice(-1)[0]).toBe("COMMIT");
    expect(t.tx.release).toHaveBeenCalledOnce();
  });

  it.each([
    ["the asset is missing", [rows()], 404],
    ["the asset is not available", [rows({ status: "Repair" })], 409],
    ["the employee is missing", [available, rows()], 404],
    ["the employee is inactive", [available, rows({ is_active: false })], 409],
  ])("rolls back when %s", async (_name, answers, status) => {
    const t = await setup();
    t.txAnswers(...answers);

    const out = await t.call(route, { body });

    expect(out.status).toBe(status);
    expect(t.txSql().slice(-1)[0]).toBe("ROLLBACK");
    expect(t.txSql()).not.toContain("COMMIT");
    expect(t.tx.release).toHaveBeenCalledOnce();
  });

  it("rolls back when a write fails", async () => {
    const t = await setup();
    t.txAnswers(available, active);
    t.tx.query.mockRejectedValueOnce(dbError());

    expect((await t.call(route, { body })).status).toBe(500);
    expect(t.txSql().slice(-1)[0]).toBe("ROLLBACK");
  });

  it("rejects missing fields before connecting", async () => {
    const t = await setup();

    expect((await t.call(route, { body: {} })).status).toBe(400);
    expect(t.connect).not.toHaveBeenCalled();
  });
});

describe("return asset", () => {
  const route = "POST /api/lakebase/assignments/return";
  const body = { asset_id: "A001" };

  it("records the holder and commits", async () => {
    const t = await setup();
    t.txAnswers(
      rows({ status: "Assigned" }),
      rows({ employee_id: "E001" }),
      rows({ assignment_id: 10 }),
    );

    const out = await t.call(route, { body });

    expect(out.status).toBe(201);
    expect(t.tx.query.mock.calls[3]?.[1]).toEqual([
      "A001",
      "E001",
      "Returned",
      "local-dev",
    ]);
    expect(t.txSql().slice(-1)[0]).toBe("COMMIT");
  });

  it.each([
    ["missing", rows(), 404],
    ["not assigned", rows({ status: "Available" }), 409],
  ])("rolls back when the asset is %s", async (_name, answer, status) => {
    const t = await setup();
    t.txAnswers(answer);

    expect((await t.call(route, { body })).status).toBe(status);
    expect(t.txSql().slice(-1)[0]).toBe("ROLLBACK");
  });
});