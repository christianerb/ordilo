import { homes, scenario } from "./dialogue-lab";
import { endurance } from "./dialogue-endurance";
import { range } from "./dialogue-range";

// Pick whole existing conversations before either arm runs. A small sample
// can exercise switches without first paying for every single-language case.
export function dialogueSample(suite: "continuity" | "range" | "endurance", count: number, pick?: string) {
  const families = homes().sort((a, b) => a.shape - b.shape || a.index - b.index);
  const cases = families.slice(0, suite === "range" ? range.length : families.length).map(home => {
    if (suite === "endurance") return endurance(home, true);
    const control = scenario(home, home.shape % 2 ? "switch" : "normal");
    if (suite === "continuity") return { home, ...control, guide: undefined };
    const example = range[home.index];
    return { home, ...example, start: control.start, id: example.language, after: example.language };
  });
  if (!Number.isInteger(count) || count < 1 || count > cases.length) throw Error("Invalid sample size");
  if (pick === undefined) return cases.slice(0, count);
  const ids = pick.split(",").map(id => id.trim());
  if (ids.length !== count || new Set(ids).size !== count) throw Error("Supply one distinct ID per case");
  return ids.map(id => {
    const sample = cases.find(item => item.id === id);
    if (!sample) throw Error("Unknown dialogue ID for this suite");
    return sample;
  });
}
