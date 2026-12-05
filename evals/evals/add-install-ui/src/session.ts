export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  company: { id: string; name: string };
};

// Stand-in until we wire up real auth.
export function useCurrentUser(): CurrentUser {
  return {
    id: "user_8f3a2c",
    name: "Dana Whitfield",
    email: "dana@northwind.example",
    company: { id: "company_51c9e0", name: "Northwind Traders" },
  };
}
