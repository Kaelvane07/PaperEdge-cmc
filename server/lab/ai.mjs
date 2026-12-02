import Anthropic from "@anthropic-ai/sdk";
import { Oops } from "../util.mjs";
import { aiFrom } from "./steps.mjs";

const PRICE = { input: 4, cacheRead: 0.2, cacheWrite: 5, output: 20 };

function modelCost(usage) {
  if (!usage) return null;
  return (
    ((usage.input_tokens ?? 0) * PRICE.input +
      (usage.cache_read_input_tokens ?? 0) * PRICE.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite +
      (usage.output_tokens ?? 0) * PRICE.output) /
    1e6
  );
}
const BETAS = ["server-side-fallback-2026-07-01"];

function explain(err) {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    console.error("[ai] the Anthropic API key was rejected");
    return new Oops("The AI isn't set up correctly. Replay still works.", 503);
  }
  if (err instanceof Anthropic.RateLimitError) return new Oops("The AI is busy. Try again in a minute.", 429);
  if (err instanceof Anthropic.APIConnectionError) return new Oops("Can't reach the AI right now.", 502);
  if (err instanceof Anthropic.APIError) {
    console.error(`[ai] API error ${err.status} ${err.requestID ?? ""}`);
    return new Oops("The AI had a problem. Try again.", 502);
  }
  return err;
}

export function createAi({ apiKey, baseURL, model }) {
  if (!apiKey || !model) return null;
  const client = new Anthropic({ apiKey, baseURL, timeout: 90_000, maxRetries: 1 });

  async function ask({ system, content, effort, maxTokens, schema }) {
    let response;
    try {
      response = await client.beta.messages.create({
        model,
        max_tokens: maxTokens,
        betas: BETAS,
        fallbacks: "default",
        output_config: { effort, ...(schema && { format: { type: "json_schema", schema } }) },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content }],
      });
    } catch (err) {
      throw explain(err);
    }
    if (response.stop_reason === "refusal")
      throw new Oops("The AI couldn't help with that. Describe a trading rule to test.", 422);
    if (response.stop_reason === "max_tokens")
      throw new Oops("That was too big to answer. Ask for something simpler.", 422);
    return response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
  }

  async function converse({ system, tools, messages, effort = "medium" }) {
    try {
      const res = await client.beta.messages.create({
        model,
        max_tokens: 16_000,
        betas: BETAS,
        fallbacks: "default",
        cache_control: { type: "ephemeral" },
        output_config: { effort },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        tools,
        messages,
      });
      res.cost = modelCost(res.usage);
      return res;
    } catch (err) {
      throw explain(err);
    }
  }

  return { ...aiFrom(ask), converse };
}
