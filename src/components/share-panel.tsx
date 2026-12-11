"use client";

import { Check, Copy, Share2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { EMBED_PARTS, EMBED_START_HEIGHT, embedPath, embedSnippets, type EmbedLayout, type EmbedPart } from "@/lib/embed";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/lib/i18n/locales";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";
import { Button } from "./ui/button";
import { Input, Select } from "./ui/form";

const noSubscription = () => () => {};

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(timer);
  }, [copied]);
  return {
    copied,
    copy: async (key: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(key);
      } catch {
        // Clipboard can be blocked; the text is selectable in the box.
      }
    },
  };
}

/** The project's link, with copy and (on phones) the system share sheet. */
export function ShareLink({ url, title }: { url: string; title: string }) {
  const { t } = useT();
  const { copied, copy } = useCopy();
  // The system share sheet exists only in some browsers (mostly phones); false while rendering on the server.
  const canShare = useSyncExternalStore(
    noSubscription,
    () => typeof navigator.share === "function",
    () => false,
  );
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Input readOnly value={url} aria-label={t("Project link")} onFocus={(event) => event.currentTarget.select()} className="font-mono text-sm" />
      <Button variant="outline" onClick={() => copy("link", url)} className="shrink-0">
        {copied === "link" ? <Check aria-hidden /> : <Copy aria-hidden />} {copied === "link" ? t("Copied") : t("Copy link")}
      </Button>
      {canShare ? (
        <Button variant="outline" className="shrink-0" onClick={() => navigator.share({ title, url }).catch(() => {})}>
          <Share2 aria-hidden /> {t("Share…")}
        </Button>
      ) : null}
    </div>
  );
}

const PART_LABELS: Record<EmbedPart, string> = {
  image: "Picture",
  summary: "Summary",
  stats: "Support and pledges",
  roadmap: "Roadmap progress",
  actions: "Buttons",
};

/** Options, a live preview, and the code to paste into another website. */
export function EmbedBuilder({ appUrl, slug, title }: { appUrl: string; slug: string; title: string }) {
  const { t } = useT();
  const id = useId();
  const { copied, copy } = useCopy();
  const [layout, setLayout] = useState<EmbedLayout>("card");
  const [lang, setLang] = useState<Locale | "">("");
  const [hide, setHide] = useState<EmbedPart[]>([]);
  const [format, setFormat] = useState<"script" | "iframe">("script");
  const [height, setHeight] = useState(EMBED_START_HEIGHT.card);
  const preview = useRef<HTMLIFrameElement>(null);

  const options = useMemo(() => ({ lang: lang || null, layout, hide }), [lang, layout, hide]);
  const snippets = useMemo(() => embedSnippets(appUrl, { slug, title }, options), [appUrl, slug, title, options]);
  const code = format === "script" ? snippets.script : snippets.iframe;
  const previewSrc = `${embedPath(slug, options)}${embedPath(slug, options).includes("?") ? "&" : "?"}id=preview`;

  // The preview reports its height, like it does on other sites. It may have loaded before
  // this page was ready to listen, so ask it once more.
  const measure = () => preview.current?.contentWindow?.postMessage({ type: "openprojectplan:measure" }, "*");
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; id?: string; height?: number };
      if (event.source !== preview.current?.contentWindow || data?.type !== "openprojectplan:resize" || typeof data.height !== "number") return;
      setHeight(Math.max(60, Math.min(Math.ceil(data.height), 4000)));
    };
    window.addEventListener("message", onMessage);
    measure();
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const toggle = (part: EmbedPart, shown: boolean) => setHide((current) => (shown ? current.filter((p) => p !== part) : [...current, part]));
  const compactParts: EmbedPart[] = ["stats", "actions"];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[0.95rem] font-bold">{t("Style")}</legend>
          <div className="flex flex-wrap gap-2">
            {(["card", "compact"] as const).map((value) => (
              <label
                key={value}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-control bg-card px-3 has-checked:border-primary has-checked:bg-primary-soft"
              >
                <input
                  type="radio"
                  name={`${id}-layout`}
                  value={value}
                  checked={layout === value}
                  onChange={() => {
                    setLayout(value);
                    setHeight(EMBED_START_HEIGHT[value]);
                  }}
                  className="size-5 accent-primary"
                />
                <span className="font-semibold">{value === "card" ? t("Full card") : t("Compact strip")}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-lang`} className="text-[0.95rem] font-bold">
            {t("Language")}
          </label>
          <Select id={`${id}-lang`} value={lang} onChange={(event) => setLang(event.target.value as Locale | "")} className="sm:w-72">
            <option value="">{t("Each visitor's own language")}</option>
            {LOCALES.map((locale) => (
              <option key={locale} value={locale} lang={locale}>
                {LOCALE_NAMES[locale]}
              </option>
            ))}
          </Select>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[0.95rem] font-bold">{t("Show")}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {EMBED_PARTS.filter((part) => layout === "card" || compactParts.includes(part)).map((part) => (
              <label key={part} className="flex min-h-10 items-center gap-2.5 text-[0.95rem]">
                <input type="checkbox" checked={!hide.includes(part)} onChange={(event) => toggle(part, event.target.checked)} className="size-5 accent-primary" />
                {t(PART_LABELS[part])}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-2">
          <div role="tablist" aria-label={t("Code to paste")} className="flex gap-1 rounded-lg bg-muted p-1">
            {(["script", "iframe"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={format === value}
                onClick={() => setFormat(value)}
                className={cn(
                  "min-h-10 flex-1 rounded-md px-3 text-sm font-bold",
                  format === value ? "bg-card text-ink shadow-sm" : "text-muted-foreground hover:text-ink",
                )}
              >
                {value === "script" ? t("Script (resizes itself)") : t("Iframe only")}
              </button>
            ))}
          </div>
          <textarea
            readOnly
            value={code}
            aria-label={t("Embed code")}
            rows={format === "script" ? 5 : 4}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full resize-none rounded-lg border border-control bg-paper p-3 font-mono text-[0.8rem] leading-relaxed text-ink"
          />
          <Button onClick={() => copy("code", code)} className="self-start">
            {copied === "code" ? <Check aria-hidden /> : <Copy aria-hidden />} {copied === "code" ? t("Copied") : t("Copy code")}
          </Button>
          <p className="text-sm text-muted-foreground">
            {format === "script"
              ? t("Paste it where the card should appear. It loads after the page, so it won't slow the site down.")
              : t("For site builders that don't allow scripts. Set the height to fit your layout.")}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-[0.95rem] font-bold">{t("Preview")}</p>
        <div className="rounded-xl border border-dashed border-line-strong bg-paper p-3 sm:p-4">
          <iframe
            ref={preview}
            key={previewSrc}
            src={previewSrc}
            title={t("Preview of the embedded card")}
            onLoad={measure}
            className="block w-full border-0"
            style={{ height, maxWidth: layout === "card" ? 560 : undefined }}
          />
        </div>
      </div>
    </div>
  );
}
