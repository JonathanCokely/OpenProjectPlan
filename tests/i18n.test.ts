import path from "node:path";
import { NextRequest } from "next/server";
import { createElement, isValidElement, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { negotiateLocale, stripLocalePrefix } from "@/lib/i18n/locales";
import { es } from "@/lib/i18n/messages/es";
import { createTranslator } from "@/lib/i18n/translator";
import { proxy } from "@/proxy";
import { collectMessageKeys, markers } from "../scripts/i18n-keys";

const keys = collectMessageKeys(path.join(process.cwd(), "src"));

describe("Spanish catalog", () => {
  it("finds the interface strings in the code", () => {
    // A sanity check on the extractor itself: if it breaks, the other checks pass vacuously.
    expect(new Set(keys.map((key) => key.text)).size).toBeGreaterThan(800);
    expect(keys.some((key) => key.text === "Browse projects")).toBe(true);
  });

  it("has a translation for every string (run `npm run i18n:check` to list gaps)", () => {
    const missing = [...new Set(keys.filter((key) => !(key.text in es)).map((key) => `${key.file}:${key.line}  ${key.text}`))];
    expect(missing).toEqual([]);
  });

  it("keeps every placeholder and tag", () => {
    const mismatched = Object.entries(es)
      .filter(([english, spanish]) => markers(english).join() !== markers(spanish).join())
      .map(([english]) => english);
    expect(mismatched).toEqual([]);
  });

  it("has no entries the code no longer uses", () => {
    const used = new Set(keys.map((key) => key.text));
    expect(Object.keys(es).filter((text) => !used.has(text))).toEqual([]);
  });

  it("has no empty translations", () => {
    expect(Object.entries(es).filter(([, spanish]) => !spanish.trim())).toEqual([]);
  });
});

describe("translator", () => {
  const en = createTranslator("en");
  const spanish = createTranslator("es");

  it("looks up text and fills in placeholders", () => {
    expect(spanish.t("Browse projects")).toBe("Ver proyectos");
    expect(spanish.t("Join {name}", { name: "Pendleton Heights" })).toBe("Unirse a Pendleton Heights");
    expect(en.t("Join {name}", { name: "Pendleton Heights" })).toBe("Join Pendleton Heights");
  });

  it("falls back to English for text without a translation", () => {
    expect(spanish.t("A sentence nobody translated, {name}", { name: "Ana" })).toBe("A sentence nobody translated, Ana");
    expect(spanish.has("A sentence nobody translated, {name}")).toBe(false);
  });

  it("picks the singular or plural form", () => {
    expect(spanish.tn(1, "{count} project", "{count} projects")).toBe("1 proyecto");
    expect(spanish.tn(0, "{count} project", "{count} projects")).toBe("0 proyectos");
    expect(en.tn(1200, "{count} project", "{count} projects")).toBe("1,200 projects");
  });

  it("turns tags into elements", () => {
    const node = spanish.rich("Use <b>Edit plan</b> to fill it in, then share this page.", { b: (chunks) => createElement("strong", null, chunks) });
    const parts = (node as ReactElement<{ children: unknown[] }>).props.children;
    expect(parts[0]).toBe("Use ");
    // Each tagged chunk is a keyed fragment around what the tag's function returned.
    const tagged = (parts[1] as ReactElement<{ children: ReactElement<{ children: string }> }>).props.children;
    expect(isValidElement(tagged)).toBe(true);
    expect(tagged.type).toBe("strong");
    expect(tagged.props.children).toBe("Editar el plan");
  });

  it("formats calendar days without moving them across time zones", () => {
    expect(en.date("2026-03-01")).toBe("Mar 1, 2026");
    expect(spanish.date("2026-03-01")).toBe("1 mar 2026");
  });

  it("shows times in the community's time zone", () => {
    // 02:30 UTC on Dec 11 is still the evening of Dec 10 in Kansas City.
    expect(en.dateTime(new Date("2026-12-11T02:30:00Z"))).toBe("Dec 10, 2026, 8:30 PM");
  });

  it("formats money in dollars in both languages", () => {
    expect(en.cents(123_400)).toBe("$1,234");
    expect(spanish.cents(123_400)).toBe("$1,234");
  });
});

describe("choosing the language", () => {
  it("reads the browser's preferences", () => {
    expect(negotiateLocale("es-MX,es;q=0.9,en;q=0.8")).toBe("es");
    expect(negotiateLocale("en-US,en;q=0.9,es;q=0.8")).toBe("en");
    expect(negotiateLocale("fr-FR,es;q=0.5")).toBe("es");
    expect(negotiateLocale("de-DE")).toBe("en");
    expect(negotiateLocale(null)).toBe("en");
  });

  it("strips a language prefix from paths", () => {
    expect(stripLocalePrefix("/es/p/maple")).toBe("/p/maple");
    expect(stripLocalePrefix("/es")).toBe("/");
    expect(stripLocalePrefix("/estate")).toBe("/estate");
    expect(stripLocalePrefix("/p/maple")).toBe("/p/maple");
  });

  const request = (url: string, init: { cookie?: string; language?: string } = {}) =>
    new NextRequest(url, {
      headers: { ...(init.cookie ? { cookie: init.cookie } : {}), ...(init.language ? { "accept-language": init.language } : {}) },
    });

  it("serves pages in the remembered language without changing the address", () => {
    const response = proxy(request("https://opp.test/p/maple", { cookie: "opp_locale=es" }));
    expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname).toBe("/es/p/maple");
  });

  it("uses the browser's language on a first visit", () => {
    const response = proxy(request("https://opp.test/", { language: "es-US,es;q=0.9" }));
    expect(new URL(response.headers.get("x-middleware-rewrite")!).pathname).toBe("/es");
  });

  it("switches languages with ?lang= and cleans up the address", () => {
    const response = proxy(request("https://opp.test/es/p/maple?lang=en&tab=files", { cookie: "opp_locale=es" }));
    expect(response.status).toBe(303);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/p/maple");
    expect(location.search).toBe("?tab=files");
    expect(response.cookies.get("opp_locale")?.value).toBe("en");
  });

  it("serves an explicit /es/ address as is, and remembers it", () => {
    const response = proxy(request("https://opp.test/es/p/maple"));
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
    expect(response.cookies.get("opp_locale")?.value).toBe("es");
  });
});
