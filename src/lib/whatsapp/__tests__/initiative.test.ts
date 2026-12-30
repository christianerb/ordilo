import {expect,it,vi} from "vitest";
import {proposalHint} from "../initiative";

const routines=vi.hoisted(()=>vi.fn());
vi.mock("../memory",()=>({memoryStore:()=>({routines})}));
vi.mock("../reminders",()=>({watchesEnabled:()=>true}));

it("keeps all optional reads inside the response budget",async()=>{
  vi.useFakeTimers();
  try {
    routines.mockReturnValueOnce(new Promise(()=>{}));
    const args=[{}, {}, {binding:"test"}, {scopes:["tasks.read"]},"recipient",{day:"2099-01-01",at:"15:00"}] as unknown as Parameters<typeof proposalHint>;
    const pending=proposalHint(...args);
    await vi.advanceTimersByTimeAsync(850);
    await expect(pending).resolves.toBeUndefined();
    expect(routines).toHaveBeenCalledOnce();
  } finally {vi.useRealTimers();}
});

it("skips a cold translated hint before reading family data", async () => {
  routines.mockClear();
  const args=[{}, {}, {binding:"test"}, {scopes:["tasks.read"]},"recipient",
    {day:"2099-01-01",at:"15:00",language:"nl"}] as unknown as Parameters<typeof proposalHint>;
  await expect(proposalHint(...args)).resolves.toBeUndefined();
  expect(routines).not.toHaveBeenCalled();
});
