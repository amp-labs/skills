// In memory for now; we'll move it to Postgres later.

export type Contact = {
  // The contact's ID in the customer's CRM.
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
};

const contactsByCustomer = new Map<string, Map<string, Contact>>();

// Adds the contact, or replaces the customer's contact that has the same ID.
export function upsertContact(customerId: string, contact: Contact): void {
  let contacts = contactsByCustomer.get(customerId);
  if (!contacts) {
    contacts = new Map();
    contactsByCustomer.set(customerId, contacts);
  }
  contacts.set(contact.id, contact);
}

export function listContacts(customerId: string): Contact[] {
  return [...(contactsByCustomer.get(customerId)?.values() ?? [])];
}
