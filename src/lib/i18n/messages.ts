import type { Translator } from "./translator";

/** Messages the app writes itself are stored in English; show them in the reader's language. */
export function revisionMessage(t: Translator["t"], message: string | null | undefined): string {
  if (!message) return t("Updated the plan");
  if (message === "Started the plan" || message === "Updated the plan") return t(message);
  const merged = /^Merged proposal #(\d+): (.*?)( \(edited by reviewer\))?$/.exec(message);
  if (merged) {
    return merged[3]
      ? t("Merged proposal #{number}: {title} (edited by reviewer)", { number: merged[1], title: merged[2] })
      : t("Merged proposal #{number}: {title}", { number: merged[1], title: merged[2] });
  }
  return message;
}
