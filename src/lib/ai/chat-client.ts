import "server-only";
import OpenAI from "openai";
import { meteredOpenAIFetch } from "@/lib/analytics/api-usage";

export function chatClient(timeout: number, apiKey = process.env.OPENAI_API_KEY) {
  return new OpenAI({ apiKey, fetch: meteredOpenAIFetch, timeout, maxRetries: 0 });
}
