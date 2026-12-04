import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { setupAssetRoutes } from "./assets";

type Handler = (req: Request, res: Response) => Promise<void>;
type Query = (text: string) => Promise<{ rows: Record<string, unknown>[] }>;

// Build the routes using a fake (mock) database.
async function setup() {
  const query = vi.fn<Query>().mockResolvedValue({ rows: [] });
  const tx = {
    query: vi.fn<Query>().mockResolvedValue({ rows: [] }),
    release: vi.fn(),
  };

  const routes = new Map<string, Handler>();
  const add = (method: string) => (path: string, handler: Handler) => {
    routes.set(`${method} ${path}`, handler);
  };

  const appkit = {
    lakebase: { query, pool: { connect: () => Promise.resolve(tx) } },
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
  await setupAssetRoutes(
    appkit as unknown as Parameters<typeof setupAssetRoutes>[0],
  );
  query.mockClear(); // forget the startup queries

  async function call(route: string, body?: unknown) {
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
    const req = { body, header: () => undefined };
    await routes.get(route)?.(
      req as unknown as Request,
      res as unknown as Response,
    );
    return out;
  }

  // The SQL that ran inside the transaction.
  const txSql = () => tx.query.mock.calls.map(([text]) => text);

  return { query, tx, call, txSql };
}

describe("reading employees", () => {
  it("returns the rows from the database", async () => {
    const { query, call } = await setup();
    query.mockResolvedValueOnce({ rows: [{ employee_id: "E001" }] });

    const out = await call("GET /api/lakebase/employees");

    expect(out.body).toEqual([{ employee_id: "E001" }]);
  });

  it("returns 500 when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { query, call } = await setup();
    query.mockRejectedValueOnce(new Error("db down"));

    const out = await call("GET /api/lakebase/employees");

    expect(out.status).toBe(500);
  });
});

describe("creating an asset", () => {
  const asset = { asset_id: "A008", asset_type: "Laptop", model: "Dell" };

  it("rejects a wrong asset id", async () => {
    const { query, call } = await setup();

    const out = await call("POST /api/lakebase/assets", {
      ...asset,
      asset_id: "B1",
    });

    expect(out.status).toBe(400);
    expect(query).not.toHaveBeenCalled();
  });

  it("returns 409 for a duplicate id", async () => {
    const { query, call } = await setup();
    query.mockRejectedValueOnce(
      Object.assign(new Error("duplicate"), { code: "23505" }),
    );

    const out = await call("POST /api/lakebase/assets", asset);

    expect(out.status).toBe(409);
  });
});

describe("assigning an asset", () => {
  const body = { asset_id: "A004", employee_id: "E001" };

  it("saves the changes for an available asset", async () => {
    const { tx, call, txSql } = await setup();
    tx.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [{ status: "Available" }] })
      .mockResolvedValueOnce({ rows: [{ is_active: true }] })
      .mockResolvedValueOnce({ rows: [{ assignment_id: 9 }] });

    const out = await call("POST /api/lakebase/assignments", body);

    expect(out.status).toBe(201);
    expect(txSql()).toContain("COMMIT");
  });

  it("undoes everything if the asset is not available", async () => {
    const { tx, call, txSql } = await setup();
    tx.query
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [{ status: "Repair" }] });

    const out = await call("POST /api/lakebase/assignments", body);

    expect(out.status).toBe(409);
    expect(txSql()).toContain("ROLLBACK");
    expect(tx.release).toHaveBeenCalled();
  });
});

describe("permission denied", () => {
  it("returns 403 when the database refuses access", async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const { query, call } = await setup();
    query.mockRejectedValueOnce(
      Object.assign(new Error("denied"), { code: "42501" }),
    );

    const out = await call("GET /api/lakebase/employees");

    expect(out.status).toBe(403);
  });
});