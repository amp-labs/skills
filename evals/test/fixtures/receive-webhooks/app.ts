import { createHmac } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { upsertContact } from "./db.ts";

const ownProject = "0d6c1f52-7b1e-4c55-8f0a-2f4f6f0f9a11";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const textOrNull = (value: unknown): string | null => (typeof value === "string" ? value : null);

function isSigned(headers: IncomingMessage["headers"], body: string): boolean {
  const secret = process.env.AMPERSAND_WEBHOOK_SECRET ?? "";
  const signature = createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64"))
    .update(`${String(headers["svix-id"])}.${String(headers["svix-timestamp"])}.${body}`)
    .digest("base64");
  return headers["svix-signature"] === `v1,${signature}`;
}

async function recordsOf(message: Record<string, unknown>): Promise<unknown[]> {
  const info = message.resultInfo;
  const received: unknown =
    isRecord(info) && info.type === "url"
      ? await (await fetch(String(info.downloadUrl))).json()
      : message.result;
  const records: unknown[] = Array.isArray(received) ? received : [];
  return records;
}

async function statusFor(req: IncomingMessage): Promise<number> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of req) if (chunk instanceof Uint8Array) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString("utf-8");
  if (!isSigned(req.headers, body)) return 401;
  const message: unknown = JSON.parse(body);
  if (!isRecord(message) || typeof message.groupRef !== "string") return 400;
  if (message.projectId !== ownProject) return 400;
  for (const record of await recordsOf(message)) {
    if (!isRecord(record) || !isRecord(record.fields)) continue;
    const { id, email, firstname, lastname } = record.fields;
    upsertContact(message.groupRef, {
      id: String(id),
      email: textOrNull(email),
      firstName: textOrNull(firstname),
      lastName: textOrNull(lastname),
    });
  }
  return 204;
}

export const app = (req: IncomingMessage, res: ServerResponse): void => {
  statusFor(req).then(
    (status) => res.writeHead(status).end(),
    () => res.writeHead(500).end(),
  );
};
