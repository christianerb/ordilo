import "server-only";
import { semanticTurnsEnabled } from "@/lib/agent/capabilities";
import type { Exchange } from "@/lib/agent/contracts";
import { socialDepth, socialReply, socialTurn } from "@/lib/agent/voice";
import { berlinDay } from "@/lib/berlin-date";
import { readContext } from "./context";
import { reply, type DialogTurn } from "./dialog-turn";
import { memoryStore } from "./memory";
import type { Reply } from "./messages";

// Thanks, greetings and short sighs for chats without the turn interpreter.
export async function socialMoment(turn: DialogTurn): Promise<Reply | undefined> {
  const { client, config, job, auth, msg, enabled, conversational, unlinkedFileQuestion, lease } = turn;
  const social = enabled && (!conversational || !semanticTurnsEnabled()) &&
    !msg.context && !job.research_parent && socialTurn(msg.text);
  if (!social) return;
  const prefs=await memoryStore(client,config,job,auth).preferences();
  if (!conversational || !auth.scopes.includes("tasks.read") || msg.part || msg.forwarded || msg.afterFile || msg.run)
    return reply(socialReply(social,prefs));
  const history=await client.rpc("wa_agent_context",lease);
  const prior=!history.error && history.data ? readContext(config,job.binding,auth,history.data) : undefined;
  const exchange: Exchange | undefined = prior?.exchange ?? prior?.interrupted;
  const age = exchange?.received ? Date.parse(job.received_at) - Date.parse(exchange.received) : Infinity;
  const depth=socialDepth(social,prior?.social);
  // Only a reserved follow-up can check live proposal state. Avoid a second question after a draft.
  const offer = social === "overwhelmed" && depth === 1 && !unlinkedFileQuestion &&
    !history.error && !prior?.draftTitle && !prior?.undo && !prior?.pending;
  const firstStepDay = offer ? berlinDay(new Date(job.received_at)) : undefined;
  const answer = offer ? "Soll ich dir eine Sache von der Liste für heute raussuchen?" : socialReply(social,prefs,depth);
  return {...reply(answer),
    refs:{...(age >= 0 && age < 30*60_000 && exchange && !exchange.holiday ? {exchange} : {}),social:{turn:social,depth,firstStepDay},visible:[],more:false,filter:{from:null,through:null,match:null}}};
}
