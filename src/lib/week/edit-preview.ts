import type { z } from "zod";
import type { Context, suggestedEdit } from "./actions";
import { quantity } from "./food";
import { type Planner, WeekError, weekDays } from "./model";
import { shopping } from "./shopping";

// Build the visible proposal from the validated operation and current cart.
// Never use generated prose as a description of a pending mutation.
export function describeEdit(plan: Planner, context: Context, edit: z.infer<typeof suggestedEdit>, calendar: boolean) {
  function card(confirm: string, text: string) {
    if (text.length > 960)
      throw new WeekError("Das passt nicht in eine Vorschau. Schick die Produkte bitte in kleineren Gruppen.");
    return { text, confirm };
  }
  switch (edit.type) {
    case "fill": {
      const days = weekDays(context.start);
      return card("Woche planen", "Soll ich euren Essensplan für die Woche vom " + days[0] +
        " bis " + days[6] + " füllen?" + (calendar ? "" : "\nDabei kann ich eure Termine nicht berücksichtigen."));
    }
    case "claim": {
      const rows = shopping(plan, context.today, weekDays(context.start)[6]).list.filter(row => edit.keys.includes(row.key));
      if (rows.length !== edit.keys.length) throw new WeekError("Die Liste hat sich geändert. Ich habe nichts gespeichert.");
      return card(edit.release ? "Freigeben" : "Übernehmen",
        (edit.release ? "Wieder für alle freigeben?" : "Übernimmst du das für euch?") + "\n" + rows.map(quantity).join("\n"));
    }
    case "buy":
      return card("Abhaken", "Als gekauft abhaken?\n" + edit.items.map(quantity).join("\n"));
    case "add":
      return card("Hinzufügen", "Auf eure gemeinsame Einkaufsliste?\n" + edit.items.map(quantity).join("\n"));
  }
}
