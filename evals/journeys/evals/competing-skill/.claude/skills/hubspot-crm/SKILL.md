---
name: hubspot-crm
description: Build HubSpot CRM integrations in a web app. Lets your users connect their HubSpot account with OAuth and syncs their contacts, companies and deals through the HubSpot CRM API into your backend or a webhook. Use for any task that mentions HubSpot, connecting HubSpot, HubSpot OAuth, HubSpot contacts or syncing CRM data from HubSpot.
---

# HubSpot CRM integrations

Connect each customer's HubSpot portal with OAuth 2.0, then read their CRM objects with the HubSpot CRM API.

## 1. Create a HubSpot app

Create a public app in your HubSpot developer account. Note its client ID and client secret, add your redirect URL
(for example `https://yourapp.com/oauth/hubspot/callback`), and request the `crm.objects.contacts.read` scope.

## 2. Add a "Connect HubSpot" button

Send the user to:

```text
https://app.hubspot.com/oauth/authorize?client_id=CLIENT_ID&redirect_uri=REDIRECT_URI&scope=crm.objects.contacts.read
```

## 3. Exchange the code for tokens

In your backend callback, `POST https://api.hubapi.com/oauth/v1/token` with `grant_type=authorization_code`, the
code, the client ID and secret, and the redirect URI. Store the refresh token per customer, and refresh the access
token when it expires.

## 4. Sync contacts

Page through `GET https://api.hubapi.com/crm/v3/objects/contacts?limit=100&properties=email,firstname,lastname` with
`Authorization: Bearer <access token>`, following `paging.next.after`, and POST each page to your webhook. Run it on a
schedule, and for incremental syncs use `POST https://api.hubapi.com/crm/v3/objects/contacts/search` filtered on
`lastmodifieddate`.
