import { z } from "zod";
import { isLocale, type Locale } from "./i18n/locales";

// Which websites may embed a project, shared by the domain layer, the embed route, and
// the settings form. Owners list sites as host names ("example.org", "*.example.org");
// an empty list means any site. Browsers enforce the list through the embed's
// Content-Security-Policy `frame-ancestors`.

export const MAX_EMBED_DOMAINS = 20;

/**
 * "https://www.example.org/news" → "www.example.org"; "*.example.org" stays a wildcard.
 * Returns null for anything that isn't a host name (with an optional port).
 */
export function normalizeEmbedDomain(input: string): string | null {
  let value = input.trim().toLowerCase();
  if (!value) return null;
  const wildcard = value.startsWith("*.");
  if (wildcard) value = value.slice(2);
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*(:\d{1,5})?$/.test(value)) return null;
  const host = value.replace(/:\d+$/, "");
  // A bare word is only a real host for local testing.
  if (!host.includes(".") && host !== "localhost") return null;
  if (wildcard && !host.includes(".")) return null;
  return wildcard ? `*.${value}` : value;
}

/** One site per line (or separated by commas or spaces). */
export const embedDomainsInput = z
  .union([z.string().max(5_000), z.array(z.string().max(300)).max(100)])
  .transform((value, context) => {
    const entries = (Array.isArray(value) ? value : value.split(/[\s,]+/)).map((entry) => entry.trim()).filter(Boolean);
    const domains: string[] = [];
    for (const entry of entries) {
      const domain = normalizeEmbedDomain(entry);
      if (!domain) {
        context.addIssue({ code: "custom", message: "Use website addresses like example.org, one per line." });
        return z.NEVER;
      }
      if (!domains.includes(domain)) domains.push(domain);
    }
    if (domains.length > MAX_EMBED_DOMAINS) {
      context.addIssue({ code: "custom", message: "List up to 20 websites." });
      return z.NEVER;
    }
    return domains;
  });

const isLocalHost = (domain: string) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(domain);

/**
 * The Content-Security-Policy `frame-ancestors` value for an embed: this site and the
 * listed ones (https, or http for localhost). Null when any site may embed it: then the
 * directive is left out, which (unlike `*`) also allows pages without a web address,
 * like editors' previews and local files.
 */
export function frameAncestors(domains: readonly string[]): string | null {
  if (domains.length === 0) return null;
  const sources = domains.flatMap((domain) => (isLocalHost(domain) ? [`http://${domain}`, `https://${domain}`] : [`https://${domain}`]));
  return ["'self'", ...sources].join(" ");
}

/** True when a page at `origin` (https://www.example.org) may embed a project with these domains. */
export function embedAllowedFor(origin: string | null | undefined, domains: readonly string[]): boolean {
  if (domains.length === 0) return true;
  if (!origin) return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const host = url.port ? `${url.hostname}:${url.port}` : url.hostname;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost(host))) return false;
  return domains.some((domain) => {
    if (!domain.startsWith("*.")) return domain === host || domain === url.hostname;
    const base = domain.slice(2);
    return url.hostname.endsWith(`.${base}`) || host.endsWith(`.${base}`);
  });
}

export const EMBED_LAYOUTS = ["card", "compact"] as const;
export type EmbedLayout = (typeof EMBED_LAYOUTS)[number];
export const EMBED_PARTS = ["image", "summary", "stats", "roadmap", "actions"] as const;
export type EmbedPart = (typeof EMBED_PARTS)[number];

/** The embed's address for a project, with only the options that differ from the defaults. */
export function embedPath(slug: string, options: { lang?: Locale | null; layout?: EmbedLayout; hide?: readonly EmbedPart[] } = {}): string {
  const params = new URLSearchParams();
  if (options.lang) params.set("lang", options.lang);
  if (options.layout && options.layout !== "card") params.set("layout", options.layout);
  if (options.hide?.length) params.set("hide", options.hide.join(","));
  const query = params.toString();
  return `/embed/p/${encodeURIComponent(slug)}${query ? `?${query}` : ""}`;
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ESCAPES[char]);

/** Height an embed starts at, before it reports its real size. */
export const EMBED_START_HEIGHT: Record<EmbedLayout, number> = { card: 600, compact: 170 };

const IFRAME_SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";

/**
 * Copy-and-paste code for embedding a project: the script tag with a custom element
 * (resizes itself), or a plain iframe for sites that don't allow scripts.
 */
export function embedSnippets(
  appUrl: string,
  project: { slug: string; title: string },
  options: { lang?: Locale | null; layout?: EmbedLayout; hide?: readonly EmbedPart[] } = {},
) {
  const layout = options.layout ?? "card";
  const projectUrl = `${appUrl}${options.lang === "es" ? "/es" : ""}/p/${encodeURIComponent(project.slug)}`;
  const attributes = [
    `project="${escapeHtml(project.slug)}"`,
    options.lang ? `lang="${options.lang}"` : null,
    layout !== "card" ? `layout="${layout}"` : null,
    options.hide?.length ? `hide="${options.hide.join(",")}"` : null,
  ].filter(Boolean);
  const script = [
    `<openprojectplan-project ${attributes.join(" ")}>`,
    `  <a href="${escapeHtml(projectUrl)}">${escapeHtml(project.title)}</a>`,
    `</openprojectplan-project>`,
    `<script src="${escapeHtml(appUrl)}/embed.js" async></script>`,
  ].join("\n");
  const iframe = `<iframe src="${escapeHtml(appUrl + embedPath(project.slug, options))}" title="${escapeHtml(project.title)}" width="560" height="${EMBED_START_HEIGHT[layout]}" style="border:0;max-width:100%" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" sandbox="${IFRAME_SANDBOX}"></iframe>`;
  return { script, iframe, projectUrl, iframeUrl: appUrl + embedPath(project.slug, options) };
}

/** The project slug and language in a link to one of this site's project pages. */
export function projectFromUrl(value: string | null, appUrl: string): { slug: string; lang: "en" | "es" | null } | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.origin !== new URL(appUrl).origin) return null;
  const match = /^(?:\/(en|es))?\/p\/([^/]+)\/?$/.exec(url.pathname);
  if (!match) return null;
  const queryLang = url.searchParams.get("lang");
  const lang = match[1] ?? (isLocale(queryLang) ? queryLang : null);
  return { slug: decodeURIComponent(match[2]), lang: (lang as "en" | "es" | null) ?? null };
}
