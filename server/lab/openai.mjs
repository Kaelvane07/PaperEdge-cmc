import { Oops } from "../util.mjs";

const DEFAULT_OPENAI_MODEL = "gpt-5.4-mini";

const PRICES = {
  "gpt-5-mini": [0.25, 0.025, 2],
  "gpt-5-nano": [0.05, 0.005, 0.4],
  "gpt-5.4-mini": [0.75, 0.075, 4.5],
  "gpt-5.4-nano": [0.2, 0.02, 1.25],
  "gpt-4.1-mini": [0.4, 0.1, 1.6],
};

export function toOpenAi({ system, tools, messages }) {
  const out = [{ role: "system", content: system }];
  for (const m of messages) {
    if (typeof m.content === "string") {
      out.push({ role: m.role, content: m.content });
      continue;
    }
    if (m.role === "assistant") {
      const textPart = m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
      const calls = m.content
        .filter((b) => b.type === "tool_use")
        .map((b) => ({
          id: b.id,
          type: "function",
          function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        }));
      out.push({ role: "assistant", content: textPart || null, ...(calls.length && { tool_calls: calls }) });
      continue;
    }

    const notes = [];
    for (const b of m.content) {
      if (b.type === "tool_result")
        out.push({ role: "tool", tool_call_id: b.tool_use_id, content: `${b.is_error ? "ERROR: " : ""}${b.content}` });
      else if (b.type === "text") notes.push(b.text);
    }
    if (notes.length) out.push({ role: "user", content: notes.join("\n\n") });
  }
  const fns = tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, strict: true, parameters: t.input_schema },
  }));
  return { messages: out, tools: fns };
}

export function fromOpenAi(choice) {
  const msg = choice?.message ?? {};
  if (msg.refusal) return { stop_reason: "refusal", content: [{ type: "text", text: msg.refusal }] };
  const content = [];
  if (msg.content) content.push({ type: "text", text: msg.content });
  for (const c of msg.tool_calls ?? []) {
    let input = {};
    try {
      input = JSON.parse(c.function?.arguments || "{}");
    } catch {
      input = { _unreadable: true };
    }
    content.push({ type: "tool_use", id: c.id, name: c.function?.name, input });
  }
  const stop =
    choice?.finish_reason === "tool_calls" || (msg.tool_calls?.length ?? 0) > 0
      ? "tool_use"
      : choice?.finish_reason === "length"
        ? "max_tokens"
        : choice?.finish_reason === "content_filter"
          ? "refusal"
          : "end_turn";
  return { stop_reason: stop, content };
}

export function costOf(model, usage) {
  const p = PRICES[model.replace(/-\d{4}-\d{2}-\d{2}$/, "")];
  if (!p || !usage) return null;
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  return ((usage.prompt_tokens - cached) * p[0] + cached * p[1] + usage.completion_tokens * p[2]) / 1e6;
}

export function createOpenAi({
  apiKey,
  model = DEFAULT_OPENAI_MODEL,
  baseURL = "https://api.openai.com/v1",
  fetchImpl = fetch,
}) {
  if (!apiKey) return null;
  const reasoning = /^(gpt-5|o\d)/.test(model);
  const noReasoningWithTools = /^gpt-(5\.[4-9]|[6-9])/.test(model);

  async function converse({ system, tools, messages, effort = "low" }) {
    const body = {
      model,
      ...toOpenAi({ system, tools, messages }),
      parallel_tool_calls: true,
      max_completion_tokens: 8000,

      ...(reasoning
        ? { reasoning_effort: noReasoningWithTools ? "none" : effort === "medium" ? "low" : effort }
        : { temperature: 0.2 }),
    };
    let res;
    try {
      res = await fetchImpl(`${baseURL}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
      });
    } catch {
      throw new Oops("Can't reach the AI right now.", 502);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        console.error("[ai] the OpenAI API key was rejected");
        throw new Oops("The AI isn't set up correctly. Replay still works.", 503);
      }
      if (res.status === 429) throw new Oops("The AI is busy. Try again in a minute.", 429);
      console.error(`[ai] OpenAI error ${res.status}: ${data?.error?.message ?? ""}`.slice(0, 300));
      throw new Oops("The AI had a problem. Try again.", 502);
    }
    const out = fromOpenAi(data.choices?.[0]);
    out.usage = data.usage;
    out.cost = costOf(model, data.usage);
    return out;
  }

  return { provider: "openai", model, converse };
}
