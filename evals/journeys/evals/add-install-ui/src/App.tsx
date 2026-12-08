import { useState } from "react";
import { Dashboard } from "./Dashboard";
import { Settings } from "./Settings";

type Page = "dashboard" | "settings";

export default function App() {
  const [page, setPage] = useState<Page>("dashboard");
  return (
    <main>
      <nav>
        <h1>Acme</h1>
        <button onClick={() => setPage("dashboard")}>Dashboard</button>
        <button onClick={() => setPage("settings")}>Settings</button>
      </nav>
      {page === "dashboard" ? <Dashboard /> : <Settings />}
    </main>
  );
}
