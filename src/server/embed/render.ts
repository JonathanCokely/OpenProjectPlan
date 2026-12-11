import type { StageTone } from "@/lib/constants";
import { EMBED_LAYOUTS, EMBED_PARTS, escapeHtml, type EmbedLayout, type EmbedPart } from "@/lib/embed";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import type { Translator } from "@/lib/i18n/translator";
import { siteConfig } from "@/lib/site";
import type { EmbedData } from "../domain/embeds";

// The embedded project card: a small, self-contained HTML page that other websites show
// in an iframe. Plain HTML with its own styles (no app JavaScript), so it loads fast on
// someone else's site. The only script reports the card's height to the parent page,
// so the iframe can grow to fit (see the loader at /embed.js).

export type EmbedOptions = {
  layout: EmbedLayout;
  /** Parts of the card to leave out. */
  hide: EmbedPart[];
  /** Set by the loader so the parent page knows which card is reporting its height. */
  id: string | null;
};

/** Options from the embed URL: `?layout=compact&hide=image,roadmap&id=opp-1`. */
export function parseEmbedOptions(params: URLSearchParams): EmbedOptions {
  const layout = params.get("layout");
  const hide = (params.get("hide") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part): part is EmbedPart => (EMBED_PARTS as readonly string[]).includes(part));
  const id = params.get("id");
  return {
    layout: (EMBED_LAYOUTS as readonly string[]).includes(layout ?? "") ? (layout as EmbedLayout) : "card",
    hide: [...new Set(hide)],
    id: id && /^[\w-]{1,64}$/.test(id) ? id : null,
  };
}

const TONES: Record<StageTone, string> = {
  neutral: "background:#fff;color:#172033;border-color:#8a9691",
  info: "background:#1f5aa6;color:#fff;border-color:#1f5aa6",
  support: "background:#ffc72c;color:#172033;border-color:#f2b705",
  work: "background:#f58220;color:#172033;border-color:#f58220",
  done: "background:#0a6b4e;color:#fff;border-color:#0a6b4e",
  muted: "background:#e9eeec;color:#4e5a66;border-color:#bcc5c1",
};

const STYLES = `
@font-face{font-family:"Overpass";src:url(/fonts/overpass-latin.woff2) format("woff2");font-weight:400 800;font-display:swap;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Overpass";src:url(/fonts/overpass-latin-ext.woff2) format("woff2");font-weight:400 800;font-display:swap;unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}
*{box-sizing:border-box}
html{color-scheme:light;-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:transparent;color:#172033;font:16px/1.5 "Overpass",ui-sans-serif,system-ui,-apple-system,"Segoe UI","Noto Sans",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit}
.card{overflow:hidden;border:1px solid #dce2df;border-radius:14px;background:#fff}
.cover{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:#e9eeec}
.body{padding:16px 18px 14px}
.tags{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-bottom:6px}
.stage{display:inline-flex;align-items:center;height:24px;padding:1px 8px 0;border:1px solid;border-radius:6px;font-size:13px;font-weight:700;line-height:1;white-space:nowrap}
.category{font-size:14px;font-weight:600;color:#4e5a66}
h1{margin:0;font-size:21px;line-height:1.2;font-weight:800;letter-spacing:-.01em;text-wrap:balance}
h1 a{text-decoration:none}h1 a:hover{text-decoration:underline}
.place{margin:4px 0 0;font-size:14px;color:#4e5a66}.place span+span::before{content:"·";margin:0 .45em}
.summary{margin:10px 0 0;font-size:15px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.money{margin-top:14px}
.amount{font-size:22px;font-weight:800}
.of{font-size:14px;color:#4e5a66}
.bar{height:8px;margin-top:6px;overflow:hidden;border-radius:999px;background:#e9eeec}
.bar>span{display:block;height:100%;border-radius:999px;background:#0a6b4e}
.note{margin:4px 0 0;font-size:12px;color:#4e5a66}
.stats{display:flex;flex-wrap:wrap;gap:4px 14px;margin:12px 0 0;padding:0;list-style:none;font-size:14px;color:#4e5a66}
.stats b{color:#172033}
.roadmap{margin-top:14px;padding-top:12px;border-top:1px solid #dce2df;font-size:14px}
.roadmap .label{display:flex;justify-content:space-between;gap:8px;font-weight:700}
.roadmap .next{margin:6px 0 0;color:#4e5a66}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.button{display:inline-flex;flex:1 1 auto;align-items:center;justify-content:center;min-height:44px;padding:0 14px;border:1px solid #8a9691;border-radius:8px;background:#fff;color:#172033;font-weight:700;font-size:15px;text-decoration:none;text-align:center;line-height:1.2}
.button:hover{border-color:#172033}
.button.primary{border-color:#0a6b4e;background:#0a6b4e;color:#fff}.button.primary:hover{background:#08553e}
.button.support{border-color:#f2b705;background:#ffc72c;color:#172033}.button.support:hover{background:#f2b705}
.foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 12px;padding:9px 18px;border-top:1px solid #dce2df;background:#f3f5f4;font-size:12px;color:#4e5a66}
.foot a{font-weight:700;color:#0a6b4e;text-decoration:none}.foot a:hover{text-decoration:underline}
.ai{color:#5b4bb7;font-weight:600}
.compact .body{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:12px 14px}
.compact .main{flex:1 1 220px;min-width:0}
.compact h1{font-size:17px}
.compact .bar{margin-top:8px}
.compact .actions{margin:0;flex:0 0 auto}
.compact .button{min-height:40px}
.message{padding:22px 18px;text-align:center}
.message p{margin:0 0 8px}
a:focus-visible{outline:3px solid #1f5aa6;outline-offset:2px}
@media (max-width:360px){.body{padding:14px}.foot{padding:9px 14px}h1{font-size:19px}}
`;

function percent(part: number, whole: number | null): number {
  if (!whole || whole <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
}

type Shell = { locale: Locale; title: string; body: string; nonce: string; id: string | null };

function shell({ locale, title, body, nonce, id }: Shell): string {
  // Reports the card's height whenever it changes, and when the parent page asks.
  const resize = `(function(){var id=${JSON.stringify(id)};function send(){var h=Math.ceil(document.documentElement.getBoundingClientRect().height);parent.postMessage({type:"openprojectplan:resize",id:id,height:h},"*")}if("ResizeObserver"in window){new ResizeObserver(send).observe(document.documentElement)}addEventListener("load",send);addEventListener("message",function(e){if(e.source===parent&&e.data&&e.data.type==="openprojectplan:measure")send()});send()})();`;
  return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<base target="_blank">
<style>${STYLES}</style>
</head>
<body>
${body}
<script nonce="${nonce}">${resize}</script>
</body>
</html>`;
}

export type RenderContext = {
  translator: Translator;
  /** Where links point: the click-through counter, which sends people on to the project. */
  linkFor: (to: "plan" | "support" | "involved") => string;
  nonce: string;
};

/** The project card. */
export function renderEmbedCard(data: EmbedData, options: EmbedOptions, { translator, linkFor, nonce }: RenderContext): string {
  const { t, tn, number, cents, compactCents, date } = translator;
  const show = (part: EmbedPart) => !options.hide.includes(part);
  const e = escapeHtml;
  const compact = options.layout === "compact";
  const place = [data.neighborhood, data.city].filter(Boolean).join(", ");
  const byline = data.organization ? data.organization.name : data.ownerName;
  const goal = data.support.fundingGoalCents;
  const pledged = data.support.pledgedCents;
  const link = (to: "plan" | "support" | "involved", label: string, kind = "") =>
    `<a class="button${kind ? ` ${kind}` : ""}" href="${e(linkFor(to))}" rel="noopener">${e(label)}</a>`;

  const money =
    goal || pledged
      ? `<div class="money">
  <div><span class="amount">${e(compact ? compactCents(pledged) : cents(pledged))}</span>${goal ? ` <span class="of">${e(t("pledged of {amount}", { amount: cents(goal) }))}</span>` : ` <span class="of">${e(t("pledged"))}</span>`}</div>
  ${goal ? `<div class="bar" role="img" aria-label="${e(t("{percent}% of the goal, pledged and not yet collected.", { percent: percent(pledged, goal) }))}"><span style="width:${percent(pledged, goal)}%"></span></div>` : ""}
  ${compact ? "" : `<p class="note">${e(t("Pledged, not yet collected."))}</p>`}
</div>`
      : "";

  const stats = `<ul class="stats">
  <li><b>${e(number(data.support.supporters))}</b> ${e(tn(data.support.supporters, "supporter", "supporters"))}</li>
  ${data.support.volunteerHours ? `<li><b>${e(number(data.support.volunteerHours))}</b> ${e(tn(data.support.volunteerHours, "volunteer hour", "volunteer hours"))}</li>` : ""}
  ${data.support.openProposals ? `<li><b>${e(number(data.support.openProposals))}</b> ${e(tn(data.support.openProposals, "open proposal", "open proposals"))}</li>` : ""}
</ul>`;

  const roadmap =
    data.roadmap.tasksTotal > 0
      ? `<div class="roadmap">
  <div class="label"><span>${e(t("Roadmap"))}</span><span>${e(t("{done} of {total} tasks done", { done: data.roadmap.tasksDone, total: data.roadmap.tasksTotal }))}</span></div>
  <div class="bar" aria-hidden="true"><span style="width:${percent(data.roadmap.tasksDone, data.roadmap.tasksTotal)}%"></span></div>
  ${
    data.roadmap.nextMilestone
      ? `<p class="next">${e(
          data.roadmap.nextMilestone.targetDate
            ? t("Next: {milestone}, by {date}", { milestone: data.roadmap.nextMilestone.title, date: date(data.roadmap.nextMilestone.targetDate) })
            : t("Next: {milestone}", { milestone: data.roadmap.nextMilestone.title }),
        )}</p>`
      : ""
  }
</div>`
      : "";

  const actions = compact
    ? `<div class="actions">${link("plan", t("See the project"), "primary")}</div>`
    : `<div class="actions">
  ${link("support", t("Support this project"), "support")}
  ${data.contactEnabled ? link("involved", t("Get involved")) : ""}
  ${link("plan", t("Read the plan"), "primary")}
</div>`;

  const header = `<div class="tags"><span class="stage" style="${TONES[data.stage.tone] ?? TONES.neutral}">${e(data.stage.label)}</span><span class="category">${e(data.category.label)}</span></div>
<h1><a href="${e(linkFor("plan"))}" rel="noopener">${e(data.title)}</a></h1>
<p class="place">${place ? `<span>${e(place)}</span>` : ""}<span>${e(t("by {name}", { name: byline }))}</span></p>`;

  const body = compact
    ? `<div class="card compact"><div class="body">
<div class="main">${header}${show("stats") ? money : ""}</div>
${show("actions") ? actions : ""}
</div>${footer(data, translator)}</div>`
    : `<div class="card">
${show("image") && data.image ? `<img class="cover" src="${e(data.image.path)}" alt="${e(data.image.alt)}" loading="lazy" decoding="async">` : ""}
<div class="body">
${header}
${show("summary") && data.summary ? `<p class="summary">${e(data.summary)}</p>` : ""}
${show("stats") ? money + stats : ""}
${show("roadmap") ? roadmap : ""}
${show("actions") ? actions : ""}
</div>${footer(data, translator)}</div>`;

  return shell({ locale: translator.locale, title: t("{title} on {site}", { title: data.title, site: siteConfig.name }), body, nonce, id: options.id });
}

/** Translated text with one `<link>…</link>` part turned into a link; everything else escaped. */
function withLink(text: string, href: string): string {
  const match = /^([\s\S]*)<link>([\s\S]*)<\/link>([\s\S]*)$/.exec(text);
  if (!match) return escapeHtml(text);
  return `${escapeHtml(match[1])}<a href="${escapeHtml(href)}" rel="noopener">${escapeHtml(match[2])}</a>${escapeHtml(match[3])}`;
}

function footer(data: EmbedData, { t }: Translator): string {
  const credit = withLink(t("Planned in the open on <link>{site}</link>", { site: siteConfig.name }), "/");
  return `<div class="foot"><span>${credit}</span>${data.translated ? `<span class="ai">${escapeHtml(t("AI translation"))}</span>` : ""}</div>`;
}

/** A short message in place of the card (the project is private, gone, or not embeddable). */
export function renderEmbedMessage(message: string, translator: Translator, options: { nonce: string; id: string | null }): string {
  const e = escapeHtml;
  const body = `<div class="card"><div class="message"><p>${e(message)}</p><p><a href="/" rel="noopener" style="font-weight:700;color:#0a6b4e">${e(
    translator.t("Browse projects"),
  )}</a></p></div></div>`;
  return shell({ locale: translator.locale, title: siteConfig.name, body, nonce: options.nonce, id: options.id });
}

/** `?lang=es` wins; otherwise the browser's language. */
export function embedLocale(params: URLSearchParams, negotiated: Locale): Locale {
  const lang = params.get("lang");
  return isLocale(lang) ? lang : negotiated;
}
