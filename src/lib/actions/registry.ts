import { taskGetSchema, taskListSchema } from "@ordilo/action-contract";

export const taskReads = {
  "tasks.list": { input: taskListSchema, scope: "tasks.read" },
  "tasks.get": { input: taskGetSchema, scope: "tasks.read" },
} as const;

import type { TaskWrite } from "@ordilo/action-contract";

export const taskWrites = {
  "tasks.create": { external: true },
  "tasks.update": { external: true },
  "tasks.complete": { external: true },
  "tasks.reopen": { external: false },
  "tasks.dismiss": { external: false },
} as const satisfies Record<TaskWrite["action"], { external: boolean }>;
