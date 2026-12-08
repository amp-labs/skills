import { useCurrentUser } from "./session";

export function Settings() {
  const user = useCurrentUser();
  return (
    <section>
      <h2>Settings</h2>
      <h3>Profile</h3>
      <p>
        {user.name} ({user.email})
      </p>
      <h3>Company</h3>
      <p>{user.company.name}</p>
    </section>
  );
}
