import { describe, expect, it } from "vitest";
import { createAnthropicTranslator } from "@/server/translation/anthropic";
import { TranslationCutOffError } from "@/server/translation/types";

type Call = { url: string; init: RequestInit };

/** A stand-in for the Messages API that answers with the given body. */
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

describe("Claude translator", () => {
  it("asks for structured JSON and returns one translation per key", async () => {
    const { calls, fetcher } = fakeApi({
      stop_reason: "end_turn",
      content: [
        {
          type: "text",
          text: JSON.stringify({
            translations: [
              { key: "title", text: "Parque de bolsillo de Maple Street" },
              { key: "section:a:body", text: "Necesitamos **sombra** y [bancas](https://example.org)." },
              { key: "not-asked-for", text: "ignored" },
            ],
          }),
        },
      ],
    });
    const translator = createAnthropicTranslator({ apiKey: "test-key", model: "claude-sonnet-5-5", effort: "low", fetch: fetcher });
    const result = await translator.translate({ from: "en", to: "es", items, context: "Project: Maple Street Pocket Park" });
    expect(result).toEqual({
      title: "Parque de bolsillo de Maple Street",
      "section:a:body": "Necesitamos **sombra** y [bancas](https://example.org).",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["anthropic-version"]).toBeTruthy();
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.output_config).toMatchObject({ effort: "low", format: { type: "json_schema" } });
    expect(body.system).toContain("usted");
    // Community text goes in the user turn as data, never in the instructions.
    expect(body.system).not.toContain("Maple Street");
    expect(JSON.parse(body.messages[0].content).items).toHaveLength(2);
  });

  it("reports errors, refusals, and cut-off answers", async () => {
    const failing = createAnthropicTranslator({ apiKey: "k", model: "m", fetch: fakeApi({ error: { message: "overloaded" } }, 529).fetcher });
    await expect(failing.translate({ from: "en", to: "es", items })).rejects.toThrow("529: overloaded");

    const refused = createAnthropicTranslator({ apiKey: "k", model: "m", fetch: fakeApi({ stop_reason: "refusal", content: [] }).fetcher });
    await expect(refused.translate({ from: "en", to: "es", items })).rejects.toThrow("declined");

    const cutOff = createAnthropicTranslator({ apiKey: "k", model: "m", fetch: fakeApi({ stop_reason: "max_tokens", content: [] }).fetcher });
    await expect(cutOff.translate({ from: "en", to: "es", items })).rejects.toBeInstanceOf(TranslationCutOffError);
  });

  it("skips the call when there's nothing to translate", async () => {
    const { calls, fetcher } = fakeApi({});
    const translator = createAnthropicTranslator({ apiKey: "k", model: "m", fetch: fetcher });
    expect(await translator.translate({ from: "en", to: "es", items: [] })).toEqual({});
    expect(calls).toHaveLength(0);
  });
});
