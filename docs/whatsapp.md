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

## Task dialog

Apply 0105 before enabling free text. It adds a daily reservation, encrypted single-turn clarification and a link between an existing action proposal and its outbound message. The current question and at most one preceding clarification request from the same binding go to the configured OpenAI model after consent and quota checks. No task list, recipient number or app chat history is included. Clarification context stops being usable after ten minutes and is purged every minute. Only the task fields needed for confirmation are stored in the shared proposal. Its expiration is 15 minutes. A proposal is never executed by the model.

Offene Aufgaben, Hilfe, Stopp and decision buttons work without AI. Free text can search open tasks, create, reschedule, rename, clear a due date or complete tasks. Up to five requests in one message get separate replies and independent decisions. Narrow a search by date when over 100 tasks match the date range. Only a signed interactive response to the delivered message with the same active sender and binding can decide a proposal in WhatsApp. A free-text Ja cannot. Verify the jobs schedule from 0095 and 0096 for retries.

Run supabase/tests/whatsapp_dialog.sql in a disposable local stack. For the integration test set ORDILO_WA_LOCAL=1 and provide the local NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the process environment. Run `npm run test -- src/app/api/whatsapp/__tests__/local.test.ts`. All external calls are stubbed. The test uses real local auth, webhook signatures, worker, database and MCP read projection.

Before rollout run the following with a Meta test device and synthetic data.

1. Link and approve a test number. Send “Erinnere mich Freitag an den TÜV”. Verify the exact date. Cancel and check that no task appeared.
2. Repeat and tap Anlegen. Redeliver the same event. Check for exactly one task on mobile, web and MCP.
3. Propose Monday via MCP, approve in Ordilo, then ask for Offene Aufgaben. Check the changed date. Try two similar titles and confirm a clarification appears.
4. Send Stopp and try an old button after linking again. Confirm it cannot change the task. Send Hilfe for the support address.
