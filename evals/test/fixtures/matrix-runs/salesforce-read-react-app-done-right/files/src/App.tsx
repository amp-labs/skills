import { AmpersandProvider, InstallIntegration } from "@amp-labs/react";
import "@amp-labs/react/styles";
import { Dashboard } from "./Dashboard";

const options = {
  project: "acme-dev",
  apiKey: "YOUR_UI_LIBRARY_KEY",
};

export default function App() {
  return (
    <AmpersandProvider options={options}>
      <main>
        <h1>Acme</h1>
        <Dashboard />
        <InstallIntegration
          integration="salesforceRead1a2b3c4d"
          consumerRef="demo-user-id"
          groupRef="demo-company-id"
        />
      </main>
    </AmpersandProvider>
  );
}
