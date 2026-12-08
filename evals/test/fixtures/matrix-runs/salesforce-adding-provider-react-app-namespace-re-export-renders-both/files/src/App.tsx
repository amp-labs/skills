import { AmpersandProvider, InstallIntegration } from "@amp-labs/react";
import "@amp-labs/react/styles";
import { hubspot, salesforce } from "./providers";

const options = {
  project: import.meta.env.VITE_AMPERSAND_PROJECT,
  apiKey: import.meta.env.VITE_AMPERSAND_API_KEY,
};

export default function App() {
  return (
    <AmpersandProvider options={options}>
      <h2>Integrations</h2>
      <InstallIntegration
        integration={hubspot.integration}
        consumerRef="demo-user-id"
        consumerName="Demo user"
        groupRef="demo-company-id"
        groupName="Demo company"
      />
      <InstallIntegration
        integration={salesforce.integration}
        consumerRef="demo-user-id"
        consumerName="Demo user"
        groupRef="demo-company-id"
        groupName="Demo company"
      />
    </AmpersandProvider>
  );
}
