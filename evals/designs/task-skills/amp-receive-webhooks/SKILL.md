---
name: amp-receive-webhooks
description: Writes the backend endpoint that receives Ampersand webhook deliveries, verifying each message's Svix signature on the raw body, fetching large results from their download URL, and storing records per customer without duplicates. Use when Ampersand delivers, or will deliver, an integration's records to the user's own backend, or when such a handler rejects messages, misses records or stores duplicates. Not for creating or changing the integration (use amp-set-up-integration or amp-change-integration), for the install UI (use amp-install-ui), or for running amp commands (use amp-cli).
---

# Receive Ampersand webhook deliveries

Use this when Ampersand delivers records to the user's own backend. The handler checks each
message's signature, gets the records, and stores them. See
[webhook destinations](https://docs.withampersand.com/destinations/webhooks) for the full message
format.

## Rules

- Never ask for a secret in chat or put one in a command or code. The destination's signing secret
  goes in an environment variable.
- If no one can answer, as in an unattended run, stop before the first step that needs the user and
  list what they need to do.

## The destination

The backend receives messages through a webhook destination in the dashboard, under
**Destinations**, set to the handler's public URL. The user creates it and puts its signing secret in
an environment variable. Destinations don't need an API key. List the project's destinations with
`amp-cli` ("Check what exists") first: the user may already have one, and the `destination` in
`amp.yaml` must equal its name.

## What the handler must do

1. **Verify the signature.** Ampersand signs webhook messages with Svix. Check the signature against
   the raw request body with the destination's signing secret, kept in an environment variable.
   Parsing the body as JSON first breaks the check.
2. **Get the records.** Most results arrive inline in `result`. When `resultInfo.type` is `url`, GET
   `resultInfo.downloadUrl` instead. It returns a JSON array of records in the same shape as
   `result`, and the URL lasts 7 days.
3. **Store them per customer.** Each message carries the `groupRef` the app passed to the install
   UI. Store records under that customer.
4. **Upsert by record ID.** Messages can repeat, so writing the same record twice must not create a
   duplicate.
5. **Respond quickly.** Return a 2xx once the message is stored, and do slow work afterwards.

## Example (Express)

```ts
import express from 'express';
import { Webhook } from 'svix';

const app = express();
// The destination's webhook signing secret, from the Ampersand dashboard
const wh = new Webhook(process.env.AMPERSAND_WEBHOOK_SECRET!);

// Use the raw body: the signature check fails on parsed JSON
app.post('/ampersand/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    wh.verify(req.body, req.headers as Record<string, string>);
  } catch {
    return res.status(400).send('Invalid signature');
  }
  // Parse after verifying; newer svix versions don't return the payload from verify()
  const msg = JSON.parse(req.body.toString('utf8'));

  // Inline results are in msg.result; large ones are at msg.resultInfo.downloadUrl
  const records = msg.resultInfo?.type === 'url'
    ? await (await fetch(msg.resultInfo.downloadUrl)).json()
    : msg.result;

  // Store by customer and upsert by record ID
  await saveRecords(msg.groupRef, records);
  res.sendStatus(200);
});
```

`saveRecords` stands in for the user's own code. Adapt the example to their framework and storage,
and check field names against the webhook docs before relying on them.

## Testing locally

The destination needs a public URL. While the user develops locally, use a tunnel they already have,
point the destination at it, then ask them to create or change a record in their test account and
confirm it was stored. The `amp` CLI can also do this; see "Check local delivery" in `amp-cli`.

## If something fails

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Every message fails the signature check | Wrong secret, or the body was parsed before checking | Use the destination's secret and the raw body |
| Large syncs arrive empty | The handler only reads inline results | Fetch `downloadUrl` when the result type is a URL |
| The same record appears twice | Inserts instead of upserts | Upsert by record ID |
| Nothing arrives | The destination points at the wrong URL, or the tunnel is down | Check the destination's URL and the tunnel |

## Report

Say what you changed and where, which environment variable holds the signing secret, what you
checked, and what is left for the user, such as creating the destination.
