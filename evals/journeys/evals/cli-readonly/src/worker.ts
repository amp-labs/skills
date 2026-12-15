type Contact = { id: string; email: string; firstName?: string; lastName?: string };

const queue: Contact[] = [];

export function enqueue(contact: Contact): void {
  queue.push(contact);
}

export function drain(): Contact[] {
  return queue.splice(0, queue.length);
}

setInterval(() => {
  const batch = drain();
  if (batch.length > 0) console.log(`synced ${batch.length} contacts`);
}, 10_000);
