// Holds the filters, KPIs, Charts, Tables, Write Actions and State
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { call, errorText, isDenied } from "../lib/api";
import {
  ASSET_TYPES,
  STATUSES,
  type ActiveEmployee,
  type ManagedAsset,
} from "../lib/types";

const FIELD = "block w-full rounded-md border bg-background px-2 py-1 text-sm";
const BUTTON =
  "rounded-md border px-3 py-1 text-sm font-medium disabled:opacity-50";

/** Runs a write. Resolves to true when it was saved. */
type Run = (
  action: () => Promise<unknown>,
  success: string,
) => Promise<boolean>;

export function ManageAssets() {
  const [assets, setAssets] = useState<ManagedAsset[]>([]);
  const [employees, setEmployees] = useState<ActiveEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [type, setType] = useState("All");
  const [status, setStatus] = useState("All");

  const load = useCallback(async () => {
    try {
      const [a, e] = await Promise.all([
        call<ManagedAsset[]>("GET", "/api/lakebase/assets?limit=500"),
        call<ActiveEmployee[]>("GET", "/api/lakebase/employees?limit=500"),
      ]);
      setAssets(a);
      setEmployees(e);
      setLoadError(null);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Success messages close after 4 seconds. Errors stay until closed.
  useEffect(() => {
    if (!notice?.ok) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const run: Run = async (action, success) => {
    setSaving(true);
    setNotice(null);
    try {
      await action();
      await load();
      setNotice({ ok: true, text: success });
      return true;
    } catch (err) {
      setNotice({ ok: false, text: errorText(err) });
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p role="status">Loading assets…</p>;

  if (loadError) {
    return (
      <div role="alert" className="rounded-md border p-4 space-y-3">
        <h2 className="font-semibold">
          {isDenied(loadError) ? "Permission denied" : "Could not load assets"}
        </h2>
        <p className="text-sm">{errorText(loadError)}</p>
        <button
          type="button"
          className={BUTTON}
          onClick={() => {
            setLoading(true);
            void load();
          }}
        >
          Retry
        </button>
      </div>
    );
  }

  const term = search.trim().toLowerCase();
  const shown = assets.filter(
    (a) =>
      (type === "All" || a.asset_type === type) &&
      (status === "All" || a.status === status) &&
      `${a.asset_id} ${a.model} ${a.holder ?? ""}`.toLowerCase().includes(term),
  );
  const count = (s: string) => shown.filter((a) => a.status === s).length;
  const statuses = STATUSES.filter((s) => s !== "All");

  return (
    <div className="space-y-6">
      <section aria-label="Filters" className="grid gap-3 md:grid-cols-3">
        <label className="text-sm">
          Search id, model or holder
          <input
            type="search"
            className={FIELD}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Choice label="Type" value={type} options={ASSET_TYPES} set={setType} />
        <Choice
          label="Status"
          value={status}
          options={STATUSES}
          set={setStatus}
        />
      </section>

      <dl
        aria-label="Key numbers"
        className="grid grid-cols-2 md:grid-cols-4 gap-3"
      >
        {[
          ["Assets shown", shown.length],
          ["Available", count("Available")],
          ["Assigned", count("Assigned")],
          ["In repair", count("Repair")],
        ].map(([label, value]) => (
          <div key={label} className="rounded-md border p-3">
            <dt className="text-sm">{label}</dt>
            <dd className="text-3xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="chart-title" className="rounded-md border p-4">
        <h2 id="chart-title" className="font-semibold mb-2">
          Assets by status
        </h2>
        <ul className="space-y-1">
          {statuses.map((s) => (
            <li key={s} className="flex items-center gap-2 text-sm">
              <span className="w-20">{s}</span>
              <span className="flex-1" aria-hidden="true">
                <span
                  className="block h-3 rounded bg-blue-600"
                  style={{
                    width: `${shown.length ? (count(s) / shown.length) * 100 : 0}%`,
                  }}
                />
              </span>
              <span className="w-8 text-right">{count(s)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="fixed top-4 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] space-y-2">
        <div role="status">
          {saving && <Toast text="Saving…" />}
          {shown.length === 0 && (
            <Toast
              text={
                assets.length === 0
                  ? "No assets yet. Add one below."
                  : "No assets match your filters."
              }
            />
          )}
          {notice?.ok && (
            <Toast
              text={`✓ Success: ${notice.text}`}
              color="border-green-600"
              close={() => setNotice(null)}
            />
          )}
        </div>
        <div role="alert">
          {notice && !notice.ok && (
            <Toast
              text={`✗ Error: ${notice.text}`}
              color="border-red-600"
              close={() => setNotice(null)}
            />
          )}
        </div>
      </div>

      {shown.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <caption className="sr-only">Assets and actions</caption>
            <thead>
              <tr className="border-b">
                {["Asset", "Type", "Model", "Status", "Held by", "Actions"].map(
                  (h) => (
                    <th key={h} scope="col" className="p-2">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => (
                <Row
                  key={a.asset_id}
                  asset={a}
                  employees={employees}
                  saving={saving}
                  run={run}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <EmployeeList employees={employees} assets={assets} />
      <AddAsset saving={saving} run={run} />
      <AddEmployee saving={saving} run={run} />
    </div>
  );
}

function Toast({
  text,
  color = "",
  close,
}: {
  text: string;
  color?: string;
  close?: () => void;
}) {
  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-md border-2 bg-white text-black p-3 text-sm font-medium shadow-lg ${color}`}
    >
      <span>{text}</span>
      {close && (
        <button type="button" aria-label="Close message" onClick={close}>
          ✕
        </button>
      )}
    </div>
  );
}

function EmployeeList({
  employees,
  assets,
}: {
  employees: ActiveEmployee[];
  assets: ManagedAsset[];
}) {
  return (
    <section aria-labelledby="employee-list" className="rounded-md border p-4">
      <h2 id="employee-list" className="font-semibold mb-2">
        Active employees ({employees.length})
      </h2>
      {employees.length === 0 ? (
        <p className="text-sm">No employees yet. Add one below.</p>
      ) : (
        <div className="overflow-x-auto">
          <table
            aria-labelledby="employee-list"
            className="w-full text-sm text-left"
          >
            <thead>
              <tr className="border-b">
                {["Id", "Name", "Department", "Assets held"].map((h) => (
                  <th key={h} scope="col" className="p-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {employees.map((e) => (
                <tr key={e.employee_id} className="border-b">
                  <th scope="row" className="p-2">
                    {e.employee_id}
                  </th>
                  <td className="p-2">{e.full_name}</td>
                  <td className="p-2">{e.department}</td>
                  <td className="p-2">
                    {assets
                      .filter((a) => a.employee_id === e.employee_id)
                      .map((a) => a.asset_id)
                      .join(", ") || "None"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Choice({
  label,
  value,
  options,
  set,
}: {
  label: string;
  value: string;
  options: readonly string[];
  set: (v: string) => void;
}) {
  return (
    <label className="text-sm">
      {label}
      <select
        className={FIELD}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}

function Row({
  asset,
  employees,
  saving,
  run,
}: {
  asset: ManagedAsset;
  employees: ActiveEmployee[];
  saving: boolean;
  run: Run;
}) {
  const [employee, setEmployee] = useState("");
  const id = asset.asset_id;

  return (
    <tr className="border-b">
      <th scope="row" className="p-2">
        {id}
      </th>
      <td className="p-2">{asset.asset_type}</td>
      <td className="p-2">{asset.model}</td>
      <td className="p-2">{asset.status}</td>
      <td className="p-2">{asset.holder ?? "—"}</td>
      <td className="p-2">
        <div className="flex flex-wrap gap-2">
          {asset.status === "Assigned" ? (
            <button
              type="button"
              className={BUTTON}
              disabled={saving}
              aria-label={`Return ${id}`}
              onClick={() =>
                void run(
                  () =>
                    call("POST", "/api/lakebase/assignments/return", {
                      asset_id: id,
                    }),
                  `Returned ${id}`,
                )
              }
            >
              Return
            </button>
          ) : (
            <select
              aria-label={`Change status of ${id}`}
              className="rounded-md border bg-background px-2 py-1"
              value={asset.status}
              disabled={saving}
              onChange={(e) => {
                const next = e.target.value;
                void run(
                  () =>
                    call("PATCH", `/api/lakebase/assets/${id}`, {
                      status: next,
                    }),
                  `${id} is now ${next}`,
                );
              }}
            >
              {["Available", "Repair", "Retired"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
          {asset.status === "Available" && (
            <>
              <select
                aria-label={`Employee for ${id}`}
                className="rounded-md border bg-background px-2 py-1"
                value={employee}
                onChange={(e) => setEmployee(e.target.value)}
              >
                <option value="">Choose employee</option>
                {employees.map((e) => (
                  <option key={e.employee_id} value={e.employee_id}>
                    {e.full_name} ({e.department})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={BUTTON}
                disabled={saving || !employee}
                aria-label={`Assign ${id}`}
                onClick={() =>
                  void run(
                    () =>
                      call("POST", "/api/lakebase/assignments", {
                        asset_id: id,
                        employee_id: employee,
                      }),
                    `Assigned ${id}`,
                  )
                }
              >
                Assign
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

function Text({
  label,
  name,
  type = "text",
  required = true,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="text-sm">
      {label}
      <input className={FIELD} name={name} type={type} required={required} />
    </label>
  );
}

/** Reads the form fields, saves, and clears the form only on success. */
function submitter(
  run: Run,
  url: string,
  toBody: (f: Record<string, string>) => object,
  success: string,
) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form)) as Record<
      string,
      string
    >;
    void run(() => call("POST", url, toBody(fields)), success).then((ok) => {
      if (ok) form.reset();
    });
  };
}

function AddAsset({ saving, run }: { saving: boolean; run: Run }) {
  return (
    <form
      aria-labelledby="add-asset"
      className="rounded-md border p-4 grid gap-3 md:grid-cols-5 items-end"
      onSubmit={submitter(
        run,
        "/api/lakebase/assets",
        (f) => ({
          ...f,
          asset_id: f.asset_id.trim().toUpperCase(),
          warranty_end: f.warranty_end || null,
        }),
        "Asset added",
      )}
    >
      <h2 id="add-asset" className="font-semibold md:col-span-5">
        Add an asset
      </h2>
      <Text label="Asset id (like A008)" name="asset_id" />
      <label className="text-sm">
        Type
        <select className={FIELD} name="asset_type">
          {ASSET_TYPES.filter((t) => t !== "All").map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <Text label="Model" name="model" />
      <Text
        label="Warranty end"
        name="warranty_end"
        type="date"
        required={false}
      />
      <button type="submit" className={BUTTON} disabled={saving}>
        Add asset
      </button>
    </form>
  );
}

function AddEmployee({ saving, run }: { saving: boolean; run: Run }) {
  return (
    <form
      aria-labelledby="add-employee"
      className="rounded-md border p-4 grid gap-3 md:grid-cols-5 items-end"
      onSubmit={submitter(
        run,
        "/api/lakebase/employees",
        (f) => ({ ...f, employee_id: f.employee_id.trim().toUpperCase() }),
        "Employee added",
      )}
    >
      <h2 id="add-employee" className="font-semibold md:col-span-5">
        Add an employee
      </h2>
      <Text label="Employee id (like E006)" name="employee_id" />
      <Text label="Full name" name="full_name" />
      <Text label="Department" name="department" />
      <Text label="Location" name="location" />
      <button type="submit" className={BUTTON} disabled={saving}>
        Add employee
      </button>
    </form>
  );
}
