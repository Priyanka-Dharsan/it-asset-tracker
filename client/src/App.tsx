import { useState } from "react";
import { ManageAssets } from "./components/AssignmentManager";
import { Reports } from "./components/Reports";

const VIEWS = ["Assets", "Reports"] as const;

export default function App() {
  const [view, setView] = useState<(typeof VIEWS)[number]>("Assets");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">IT Asset Tracker</h1>
        <nav aria-label="Main" className="flex gap-2">
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-current={view === v ? "page" : undefined}
              onClick={() => setView(v)}
              className={`rounded-md border px-3 py-1 text-sm ${view === v ? "font-bold underline" : ""}`}
            >
              {v}
            </button>
          ))}
        </nav>
      </header>
      <main className="p-6 max-w-7xl mx-auto">
        {view === "Assets" ? <ManageAssets /> : <Reports />}
      </main>
    </div>
  );
}