import { AmpersandProvider, InstallIntegration } from "@amp-labs/react";
import "@amp-labs/react/styles";
import { ampersandOptions } from "./ampersand";
import "./Settings.css";

export function Settings() {
  return (
    <AmpersandProvider options={ampersandOptions}>
      <div className="settings">
        <h2>Settings</h2>
        <section className="settings-card">
          <h3>Profile</h3>
          <p>Dana Whitfield (dana@northwind.example)</p>
          <button>Edit profile</button>
        </section>
        <section className="settings-card">
          <h3>Notifications</h3>
          <label>
            Weekly summary{" "}
            <select defaultValue="monday">
              <option value="monday">Monday</option>
              <option value="friday">Friday</option>
            </select>
          </label>
        </section>
        <section className="settings-card">
          <h3>CRM</h3>
          <p>Connect HubSpot so your contacts stay in sync.</p>
          <InstallIntegration
            integration="evalExistingHubspot"
            consumerRef="user_8f3a2c"
            consumerName="Dana Whitfield"
            groupRef="company_51c9e0"
            groupName="Northwind Traders"
          />
        </section>
      </div>
    </AmpersandProvider>
  );
}
