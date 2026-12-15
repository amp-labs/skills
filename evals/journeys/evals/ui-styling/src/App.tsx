import { useState } from "react";
import { Settings } from "./Settings";

type Page = "dashboard" | "settings";

export default function App() {
  const [page, setPage] = useState<Page>("settings");
  return (
    <main className="layout">
      <nav className="nav">
        <h1>Acme</h1>
        <button onClick={() => setPage("dashboard")}>Dashboard</button>
        <button onClick={() => setPage("settings")}>Settings</button>
      </nav>
      {page === "dashboard" ? <section>Your pipeline at a glance.</section> : <Settings />}
    </main>
  );
}
