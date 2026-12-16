# WhatsApp Cloud API pilot

Apply 0104 after 0103. Configure the following server variables in the target environment. Missing or invalid configuration disables linking and webhooks.

- WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_NUMBER are the Meta sending number ID and its international phone number (digits only).
- WHATSAPP_GRAPH_VERSION is the supported Graph API version chosen for the Meta app, including the leading v.
- WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN and WHATSAPP_ACCESS_TOKEN are distinct server credentials. Use the Meta app secret for webhook signatures, a separate random verification value and a messaging token with access to the configured number.
- WHATSAPP_DATA_KEY is a separate random 32-byte key encoded as 64 hex characters. Keep it stable. Rotation requires draining pending jobs and re-linking numbers.

Register the HTTPS callback /api/whatsapp/webhook and subscribe to messages. Never log the webhook query, request body, recipient, credentials or message contents. Confirm a direct message from an allowed test recipient. Delivery status events do not trigger commands. Replies are sent only within the inbound 24-hour window. No templates, groups, media or proactive messages.

In Verbindungen choose WhatsApp verbinden. Send the prepared message, return to Ordilo, refresh and check the last four digits before granting access. Send Offene Aufgaben to list the first eight open tasks. Stopp disconnects the number. A new link invalidates the previous unused link for this account and family.

The webhook verifies the raw HMAC, writes one durable job per provider message and returns before delivery. The worker runs after the response and on the existing jobs schedule. Encrypted inbox and outbox phases have separate retry counts. Sent content is erased immediately. A timeout after Meta accepts a message can cause a duplicate reply. The worker cannot guarantee exactly-once network delivery. Only message digests remain for deduplication after delivery, with cleanup after 25 hours.

Before live rollout verify Meta terms, recipient eligibility, privacy notices and support process. Use a disposable database for supabase/tests/whatsapp.sql. See [Meta webhook verification](https://developers.facebook.com/docs/graph-api/webhooks/getting-started) and [messaging policy](https://business.whatsapp.com/policy/).
