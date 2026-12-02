import { Oops } from "../util.mjs";
import { DESIGN_PROMPT, DESIGN_SCHEMA, REVIEW_PROMPT } from "./prompts.mjs";

export function aiFrom(ask) {
  return {
    async design(context) {
      const raw = await ask({
        system: DESIGN_PROMPT,
        content: JSON.stringify(context),
        effort: "medium",
        maxTokens: 12_000,
        schema: DESIGN_SCHEMA,
      });
      try {
        const { reply, strategies } = JSON.parse(raw);
        if (typeof reply === "string" && Array.isArray(strategies))
          return { reply: reply.slice(0, 800), strategies: strategies.slice(0, 3) };
      } catch {}
      throw new Oops("The AI answer was unreadable. Try again.", 502);
    },
    async review(context) {
      return (
        await ask({ system: REVIEW_PROMPT, content: JSON.stringify(context), effort: "low", maxTokens: 3000 })
      ).slice(0, 1500);
    },
  };
}
