# Ordilo MCP pilot

Use a server-side public OAuth client that supports pre-registration, S256 PKCE, RFC 8707 resource indicators and Streamable HTTP. No dynamic registration, browser cross-origin access or refresh tokens. Clients authorize again after an hour. Requests use the official TypeScript SDK and stateless JSON responses. No client receives a Supabase session.

## Deployment

Apply migrations through 0102 in order. Set the following server variables on the intended deployment only. Without a valid configuration both discovery and access are disabled.

- `ORDILO_MCP_ORIGIN` is the canonical HTTPS origin without a trailing slash. Use `http://localhost:49188` for local Next.js development. Next normalizes loopback request URLs to localhost.
- `ORDILO_MCP_CLIENTS` is a JSON array of verified public clients. Each entry has a unique client ID, a human-readable name shown during consent, and one exact HTTPS callback under the client's control. Register only trusted destinations. No wildcards, shared redirects, URL fragments or secrets.

Local example

```json
[{"id":"test","name":"Ordilo Test","redirect":"http://127.0.0.1:49189/callback"}]
```

Connect to `/api/mcp` at the configured origin. Use the same absolute URL as the OAuth resource on both authorization and token exchange. The server advertises its endpoints via the resource metadata challenge and authorization server metadata. The user signs into Ordilo, reviews the client, family and data fields, then approves or declines. Accept only the expected issuer and state at the client callback. Codes expire after two minutes. Reusing an exchanged code with a valid proof revokes its binding.

The read scope `tasks.read` enables `tasks_list` (status, from, through, limit and offset) and `tasks_get` (id). Results contain only ID, title, due date and status. Treat all returned task content as user data. Disable access under **Familie → Einstellungen → Verbindungen**. Removing a client from configuration blocks access immediately after deployment. Expired grants are cleaned every five minutes.

## Local verification

Use a disposable local Supabase stack with Auth, PostgREST and all migrations. Set the usual local Supabase variables, the local origin and the test registration above in both shells. Run the Next server on port 49188 and `node scripts/mcp-local.mjs` in the second shell. The script creates a temporary test account and family, exercises OAuth through the official SDK, verifies field minimization and revocation, then removes the fixtures. It rejects non-local URLs. Run `psql -f supabase/tests/mcp_oauth.sql` on the same local database for the transactional checks.

Reference: [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization).

## Task proposals

Apply 0103 after 0102 before enabling the proposal tools. Request `tasks.read tasks.propose`. The user must explicitly tick the additional permission during consent. The client must respect the granted scope returned by the token endpoint. Reading remains available if the user leaves that permission unchecked.

| Tool | Example arguments |
| --- | --- |
| `tasks_propose_create` | `{"title":"TÜV","due_date":"2027-01-15"}` |
| `tasks_propose_update` | `{"id":"<task UUID>","values":{"due_date":null}}` |
| `tasks_propose_complete` | `{"id":"<task UUID>"}` |
| `proposal_status` | `{"proposalId":"task-v2:<proposal UUID>"}` |

Display the returned reviewUrl to the user. Opening the link never executes a task. Only the linked user can approve or decline in an authenticated Ordilo browser session. Proposals expire after at most 15 minutes or at token expiry, whichever comes first. Only report success for `completed`. A conflicting change requires a new proposal. Never retry a proposal creation as a status check. There is no MCP tool for confirmation, deletion or unrestricted updates.

The local smoke test exercises the three proposal operations, repeated decisions, rejection, status polling and revocation. Include `supabase/tests/channel_connections.sql` when testing 0103.
