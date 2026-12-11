import type { Locale } from "@/lib/i18n/locales";

/** One piece of text to translate. `markdown` keeps headings, lists, links, and emphasis intact. */
export type TranslationItem = { key: string; text: string; format: "plain" | "markdown" };

export type TranslationRequest = {
  from: Locale;
  to: Locale;
  items: TranslationItem[];
  /** A line of context for the model, e.g. the project's title and neighborhood. */
  context?: string;
};

/**
 * The AI agent that translates project content. The production one calls Claude
 * (`anthropic.ts`); tests use a fake. Returns a translation for every key it was given.
 */
export interface MachineTranslator {
  /** Shown to organizers ("Translated by claude-sonnet-5-5"). */
  readonly model: string;
  translate(request: TranslationRequest): Promise<Record<string, string>>;
}

/** The model ran out of room before finishing. Smaller pieces usually work. */
export class TranslationCutOffError extends Error {
  constructor() {
    super("The translation was cut off before it finished.");
    this.name = "TranslationCutOffError";
  }
}
