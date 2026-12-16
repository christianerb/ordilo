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
