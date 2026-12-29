import type { WeekTool } from "@/lib/agent/household-tools";
import { groundedProducts, shoppingList } from "@/lib/agent/shopping";
import type { Context } from "./actions";
import { suggestMeals } from "./alternatives";
import { type Planner, WeekError, settingsFor, weekDays } from "./model";
import { logistics } from "./plan";
import { cookbook } from "./catalog";
import { norm } from "./model";
import { schoolMember } from "./school";
import { product, quantity } from "./food";
import { claim } from "./household";
import { shopping } from "./shopping";
import { shoppingAnswer } from "./shopping-questions";
import { claimIntent, plain, type Intent } from "./groceries";

export function toolIntent(p: Planner, c: Context, tool: WeekTool, current: string, previousProduct?: string): Intent {
  if (tool.kind === "weekPlan") {
    const operation = tool.input.operation;
    switch (operation.action) {
      case "recipe": {
        const { selection } = operation;
        if (!groundedProducts(current,[selection])) throw new WeekError("Welches Rezept aus eurem Kochbuch meinst du?");
        const key = norm(selection);
        const recipes = cookbook(p).filter((recipe,i) => /^\d+$/.test(key)
          ? i + 1 === Number(key) : norm(recipe.title).includes(key));
        if (recipes.length !== 1) return {view:"cookbook", note:"Welches Rezept meinst du?"};
        return {view:"recipe",recipe:recipes[0].id};
      }
      case "briefing":
        return {view:"meals",cmd:{type:"briefing",enabled:operation.enabled}};
      case "portions": {
        const { day, people } = operation;
        if (day < c.today || day !== c.start) throw new WeekError("Bitte prüfe den Tag im Essensplan.");
        const existing = p.days.find(d => d.day === day);
        const value = existing ?? { day, timeFromWeek:"normal" as const,
          minutes:logistics(p,c.events,c.members,day).limit };
        return {view:"day",cmd:{type:"day",value:{...value,people,peopleFromWeek:false}}};
      }
      case "school": {
        const {person,from,start,end,subjects,pack} = operation;
        if (from !== c.start || !groundedProducts(current,[person,...subjects,...pack]))
          throw new WeekError("Bitte prüfe den Namen, die Fächer und die Packliste.");
        const member = schoolMember(c.members,person);
        return {view:"calendar",cmd:{type:"school",value:{member,from,start,end,subjects,pack}}};
      }
    }
  }
  if (tool.kind === "mealPlan") {
    const { action, slot, onlyStock, diet, minutes, exclude } = tool.input;
    if (action === "suggest") {
      const day = c.start;
      const rules = settingsFor(p, day);
      const special = p.days.find(d => d.day === day);
      const available = special?.minutes ?? logistics(p, c.events, c.members, day).limit;
      return suggestMeals(p, c, day, slot, special?.people ?? rules.people,
        Math.min(minutes ?? available, available), onlyStock, [...rules.exclude, ...exclude],
        rules.diet === "vegan" ? rules.diet : diet ?? rules.diet);
    }
    if (action === "fill" && (onlyStock || diet || minutes || exclude.length))
      throw new WeekError("Für den Wochenplan gelten eure gespeicherten Essensregeln. Soll ich dir erst passende Gerichte vorschlagen?");
    return { view: action === "day" ? "day" : "meals", cmd: action === "fill" ? { type: "fill" } : undefined };
  }
  const { action, items } = tool.input;
  if (action === "compare") {
    const cart = shopping(p, c.today, weekDays(c.start)[6]).list;
    const supplies = p.pantry.filter(lot => lot.amount > 0 && (!lot.expires || lot.expires >= c.today));
    const overlap = cart.filter(row => supplies.some(lot => product(lot.name) === product(row.name)));
    const note = [
      "Einkaufsliste: " + cart.length + " offene Posten.",
      "Vorrat: " + supplies.length + " Einträge mit Bestand und ohne abgelaufenes Datum.",
      overlap.length ? "Auf beiden Listen: " + overlap.slice(0, 5).map(row => row.name).join(", ") +
        (overlap.length > 5 ? " und weitere." : ".") + " Die Menge im Vorrat muss nicht reichen."
        : "Keine gleichen Produktnamen in diesen Einträgen.",
    ].join("\n");
    return { view: "shopping", only: true, note, choices: [["Einkaufsliste", "shopping"], ["Vorrat", "stock"]] };
  }
  if (action === "stock") return { view: "stock" };
  if (action === "list") return { view: "shopping" };
  if (action === "mine" || action === "free" || action === "all")
    return shoppingAnswer(p, c, { kind: action }) ?? { view: "shopping" };
  const names = items.map(i => i.name);
  const byReference = (action === "owner" || action === "pantry") &&
    names.length === 1 && !!previousProduct && names[0] === previousProduct;
  if (!items.length || !shoppingList.safeParse(names).success ||
      new Set(names.map(product)).size !== items.length || (!byReference && !groundedProducts(current, names)))
    throw new WeekError("Welche Produkte meinst du genau? Ich habe die Liste so gelassen.");
  if (action === "owner" || action === "pantry") {
    if (names.length !== 1) throw new WeekError("Welches einzelne Produkt meinst du?");
    const result = shoppingAnswer(p, c, { kind: action, name: names[0] }, true);
    if (!result) throw new WeekError("Zu „" + names[0] + "“ habe ich gerade keine Angabe.");
    return result;
  }
  if (action === "add") return { view: "shopping", cmd: { type: "add", items } };
  const cart = shopping(p, c.today, weekDays(c.start)[6]).list;
  const rows = names.map(name => {
    const matches = cart.filter(row => product(row.name) === product(name));
    if (matches.length !== 1) throw new WeekError("Ich finde „" + name + "“ nicht eindeutig auf eurer Liste.");
    const owner = claim(p, c.today, matches[0].key);
    if (action === "bought" && owner && owner.actor !== c.actor) throw new WeekError("Um „" + name + "“ kümmert sich schon jemand anderes.");
    return matches[0];
  });
  if (action === "bought") {
    if (rows.some((r,i) => r.amount !== items[i].amount || r.unit !== items[i].unit)) {
      if (rows.length === 1) return {
        view: "shopping", only: true,
        note: "Ihr braucht noch " + quantity(rows[0]) + ". Soll ich die ganze Menge abhaken?",
        choices: [["Alles davon", "buy " + cart.indexOf(rows[0])], ["Liste zeigen", "shopping"]],
      };
      throw new WeekError("Bitte prüfe die offenen Mengen. Ich habe noch nichts abgehakt.");
    }
    return { view: "shopping", cmd: { type: "buy", items: rows.map(plain) } };
  }
  return claimIntent(p, c, cart, rows.map(r => r.key), action === "release");
}
