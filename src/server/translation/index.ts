import { env } from "../env";
import { createAnthropicTranslator } from "./anthropic";
import type { MachineTranslator } from "./types";

export type { MachineTranslator, TranslationItem, TranslationRequest } from "./types";

let configured: MachineTranslator | null | undefined;

/** The configured translation agent, or null when no ANTHROPIC_API_KEY is set. */
export function getMachineTranslator(): MachineTranslator | null {
  if (configured === undefined) {
    const { apiKey, model, effort } = env.translation;
    configured = apiKey ? createAnthropicTranslator({ apiKey, model, effort }) : null;
  }
  return configured;
}
