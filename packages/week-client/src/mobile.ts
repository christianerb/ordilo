import type { Snapshot } from "./index";
import type { Ingredient, Meal, Planner, Recipe, PlanEvent } from "../../../src/lib/week/model";

export interface MobileWeek extends Snapshot {
  today: string;
  through: string;
  briefing: boolean;
  members: { id: string; name: string }[];
  changes: { day: string; by: string; description: string }[];
  recipes: (Recipe & { blocked: string | null })[];
  pantry: Planner["pantry"];
  month: string;
  spentMonth: number;
  spentWeek: number;
  days: {
    day: string;
    people: number;
    away: string[];
    conflicts: string[];
    free: string[];
    schedule: (PlanEvent & { ride?: Planner["rides"][number]; depart: string | null })[];
    meals: (Meal & { title: string; minutes: number; blocked: string | null })[];
  }[];
  cart: {
    estimate: number;
    unknown: number;
    list: (Ingredient & {
      key: string;
      ticket: string;
      group: string;
      owner: string | null;
      mine: boolean;
      reasons: string[];
      estimate: number | null;
      best: { store: string; cost: number } | null;
    })[];
  };
}
