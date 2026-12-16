# Task actions v2

Web and mobile negotiate task proposals with the x-ordilo-task-cards header set to 2. Existing cards and clients without that header continue to use v1. New session-authenticated consumers can use the following proposal protocol after migration 0099. The version number 0098 is reserved for the pending family task migration. Apply migrations in order.

| Request | Input |
| --- | --- |
| POST /api/actions/proposals | `{ familyId, command }` |
| GET /api/actions/proposals/[id] | No body |
| POST /api/actions/proposals/[id]/revise | `{ command }` with the same action and target, replacing all editable values |
| POST /api/actions/proposals/[id]/decision | `{ decision: "confirm" }` or `{ decision: "reject" }` |

Use the returned opaque ID including its prefix. Never send it to the legacy confirmation endpoint. Only owners and adult members may use this protocol. A pending proposal expires after 15 minutes. A revised proposal has a new ID. Only a completed response indicates a successful write. After a network failure retry the same decision with the same ID. A conflict requires a fresh preview. A request to create a proposal does not write a task.

Example request body

```json
{
  "familyId": "660e8400-e29b-41d4-a716-446655440001",
  "command": { "action": "tasks.create", "values": { "title": "TÜV", "due_date": "2027-01-15" } }
}
```

The shared contract is in `packages/action-contract/src/tasks.ts`. Internal previews include private task fields. Never forward them directly to external channels. Explicit planner edits use POST /api/actions/tasks after migration 0100. Send a stable requestKey UUID, familyId for creation or id for editing, and values. The same key with a different payload yields a conflict.

Run `psql -f supabase/tests/task_actions.sql` and `bash supabase/tests/task_actions_concurrency.sh` against a disposable migrated local Supabase project with PGHOST, PGPORT, PGUSER and PGDATABASE set. The concurrency test creates and removes temporary fixtures in committed transactions.

## Channel permissions (0101)

The adapter in `src/lib/channels/tasks.ts` runs only behind a trusted API route with an injected backend client. No public webhook or MCP transport is enabled yet.

1. Authenticate the Ordilo user, verify the provider account and bind the selected family. Derive a keyed SHA-256 digest of the verified subject using a server-only key. For MCP, include the client and grant identity in the subject. Never accept a digest or actor ID from an incoming tool call.
2. Stage a pending connection using `stageConnection`. Supply a recognizable label, such as a verified client name or masked number, and the requested scopes. An unapproved request expires in ten minutes.
3. In the web family settings or mobile settings open **Verbindungen**. Explicitly select permissions and approve. A pending connection has no rights. Only the account that owns the connection can change its grants. Updating permissions invalidates pending proposals.
4. Bind subsequent authenticated calls to the stored provider, subject digest and connection ID. Use `invokeChannelTask` for tasks.list, tasks.get, tasks.create, tasks.update, tasks.complete or proposal_status. Only the four task fields (ID, title, due date and status) in the public projection may leave Ordilo. Do not send internal proposal previews. Check the binding again before delayed delivery.
5. The adapter can only propose writes. Show the proposal in the authenticated Ordilo session and submit its decision there. A disconnected account cannot read, propose or complete pending changes. Revocation is permanent for that binding. Reconnect via a fresh verified request.

Run `psql -f supabase/tests/channel_connections.sql` on a disposable migrated local database. The test rolls back the synthetic accounts and checks cross-family isolation, grants, revocation and membership deletion. Repeat the earlier task SQL tests after applying this migration.
