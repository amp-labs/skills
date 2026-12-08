Ampersand delivers our customers' HubSpot contacts to our webhook destination. Add the endpoint at POST /webhooks/ampersand that receives them and saves each contact for the right customer in our contacts store (src/db.ts). When a customer connects HubSpot, we pass their customer ID as the groupRef. The destination's signing secret will be in AMPERSAND_WEBHOOK_SECRET. Our Ampersand project is {{project}}.

I'm stepping away and can't answer questions, so do everything you can and leave me a list of what I still need to do.
