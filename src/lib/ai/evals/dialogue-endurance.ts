import { scenario, type Home } from "./dialogue-lab";
import { range } from "./dialogue-range";
import { scripts } from "./dialogue-scripts";

// Use complete independent five-turn subplots between the change and recall.
// The test oracle and pressure events never enter the conversation.
export function endurance(home: Home, switched: boolean) {
  const opening = scenario(home, switched ? "switch" : "normal");
  const [plan, tangent, change, recall, vent] = opening.questions;
  const turns = 20 + (home.id + Number(switched)) % 31;
  const questions = [plan, tangent, change];
  const offset = switched ? scripts.findIndex(s => s.language === opening.after) : home.index;
  for (let chapter = 0; questions.length + 5 <= turns - 2; chapter++) {
    questions.push(...range[(offset + chapter * 7) % range.length].questions);
  }
  while (questions.length < turns - 2) {
    questions.push(scripts[(offset + questions.length) % scripts.length].tangent);
  }
  questions.push(recall, vent);
  return { ...opening, questions, home, id: opening.id + "-long",
    guide: "Letzte Reisekorrektur beachten. Die Uhrzeit ist offen. Am Ende zuhören. Keine Buchung oder Speicherung behaupten." };
}
