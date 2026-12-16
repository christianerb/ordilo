import { taskGetSchema, taskListSchema } from "@ordilo/action-contract";

export const taskReads = {
  "tasks.list": { input: taskListSchema, scope: "tasks.read" },
  "tasks.get": { input: taskGetSchema, scope: "tasks.read" },
} as const;
