import { describe, expect, it } from "vitest";
import { createGeminiTranslator } from "@/server/translation/gemini";
import { TranslationCutOffError } from "@/server/translation/types";

type Call = { url: string; init: RequestInit };

/** A stand-in for the Gemini generateContent API that answers with the given body. */
function fakeApi(body: unknown, status = 200) {
  const calls: Call[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}

const items = [
  { key: "title", text: "Maple Street Pocket Park", format: "plain" as const },
  { key: "section:a:body", text: "We need **shade** and [benches](https://example.org).", format: "markdown" as const },
];

describe("Gemini translator", () => {
  it("asks for structured JSON and returns one translation per key", async () => {
    const { calls, fetcher } = fakeApi({
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "thinking..." },
              {
                text: JSON.stringify({
                  translations: [
                    { key: "title", text: "Parque de bolsillo de Maple Street" },
                    { key: "section:a:body", text: "Necesitamos **sombra** y [bancas](https://example.org)." },
                    { key: "not-asked-for", text: "ignored" },
                  ],
                }),
              },
            ],
          },
        },
      ],
    });
    const translator = createGeminiTranslator({ apiKey: "test-key", model: "gemini-3.8-flash", effort: "low", fetch: fetcher });
    const result = await translator.translate({ from: "en", to: "es", items, context: "Project: Maple Street Pocket Park" });
    expect(result).toEqual({
      title: "Parque de bolsillo de Maple Street",
      "section:a:body": "Necesitamos **sombra** y [bancas](https://example.org).",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.generationConfig).toMatchObject({
      responseMimeType: "application/json",
      responseJsonSchema: { type: "object" },
      thinkingConfig: { thinkingLevel: "low" },
    });
    const systemText = body.systemInstruction.parts[0].text;
    expect(systemText).toContain("usted");
    // Community text goes in the user turn as data, never in the instructions.
    expect(systemText).not.toContain("Maple Street");
    expect(JSON.parse(body.contents[0].parts[0].text).items).toHaveLength(2);
  });

  it("reports errors, refusals, and cut-off answers", async () => {
    const failing = createGeminiTranslator({ apiKey: "k", model: "m", fetch: fakeApi({ error: { message: "overloaded" } }, 503).fetcher });
    await expect(failing.translate({ from: "en", to: "es", items })).rejects.toThrow("503: overloaded");

    const blockedPrompt = createGeminiTranslator({
      apiKey: "k",
      model: "m",
      fetch: fakeApi({ promptFeedback: { blockReason: "SAFETY" } }).fetcher,
    });
    await expect(blockedPrompt.translate({ from: "en", to: "es", items })).rejects.toThrow("declined");

    const refused = createGeminiTranslator({
      apiKey: "k",
      model: "m",
      fetch: fakeApi({ candidates: [{ finishReason: "SAFETY", content: { parts: [] } }] }).fetcher,
    });
    await expect(refused.translate({ from: "en", to: "es", items })).rejects.toThrow("declined");

    const cutOff = createGeminiTranslator({
      apiKey: "k",
      model: "m",
      fetch: fakeApi({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }] }).fetcher,
    });
    await expect(cutOff.translate({ from: "en", to: "es", items })).rejects.toBeInstanceOf(TranslationCutOffError);
  });

  it("skips the call when there's nothing to translate", async () => {
    const { calls, fetcher } = fakeApi({});
    const translator = createGeminiTranslator({ apiKey: "k", model: "m", fetch: fetcher });
    expect(await translator.translate({ from: "en", to: "es", items: [] })).toEqual({});
    expect(calls).toHaveLength(0);
  });
});
