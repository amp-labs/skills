import { AmpersandProvider } from "@amp-labs/react";
import "@amp-labs/react/styles";
import { useState } from "react";
import { Dashboard } from "./Dashboard";
import { Integrations } from "./Integrations";

const ampersandOptions = {
  project: import.meta.env.VITE_AMPERSAND_PROJECT,
  apiKey: import.meta.env.VITE_AMPERSAND_API_KEY,
};

type Page = "dashboard" | "integrations";

export default function App() {
  const [page, setPage] = useState<Page>("dashboard");
  return (
    <AmpersandProvider options={ampersandOptions}>
      <main>
        <nav>
          <h1>Acme</h1>
          <button onClick={() => setPage("dashboard")}>Dashboard</button>
          <button onClick={() => setPage("integrations")}>Integrations</button>
        </nav>
        {page === "dashboard" ? <Dashboard /> : <Integrations />}
      </main>
    </AmpersandProvider>
  );
}
