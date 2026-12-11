import { after } from "next/server";
import { createTranslator } from "@/lib/i18n/translator";
import { getEmbedData, isDomainError, recordEmbedEvent } from "@/server/domain";
import { anonymousCtx, countable, embeddingSite, embedHtmlResponse, newNonce, requestLocale } from "@/server/embed/http";
import { parseEmbedOptions, renderEmbedCard, renderEmbedMessage } from "@/server/embed/render";
import { db } from "@/server/db";

// The embedded project card other websites show in an iframe:
//   /embed/p/<slug>?lang=es&layout=compact&hide=image,roadmap
// Public projects only. Owners can turn embedding off or limit it to their own sites
// (enforced by the browser through frame-ancestors). See /embed.js for the loader.
export async function GET(request: Request, context: RouteContext<"/embed/p/[slug]">) {
  const { slug } = await context.params;
  const locale = requestLocale(request);
  const translator = createTranslator(locale);
  const options = parseEmbedOptions(new URL(request.url).searchParams);
  const nonce = newNonce();
  try {
    const data = await getEmbedData(anonymousCtx(request), slug, locale);
    // Clicks arrive from inside the card, so the card passes along which site it's on.
    const site = embeddingSite(request);
    const html = renderEmbedCard(data, options, {
      translator,
      nonce,
      linkFor: (to) => `/embed/go/${encodeURIComponent(data.slug)}?to=${to}&lang=${locale}${site ? `&site=${encodeURIComponent(site)}` : ""}`,
    });
    if (countable(request)) after(() => recordEmbedEvent(db, data.id, site, "view"));
    return embedHtmlResponse(html, { ancestors: data.embedDomains, nonce, cache: "private, max-age=60" });
  } catch (error) {
    if (!isDomainError(error)) throw error;
    const off = error.code === "forbidden";
    const message = off ? translator.t("This project's owners turned off embedding.") : translator.t("This project isn't available.");
    return embedHtmlResponse(renderEmbedMessage(message, translator, { nonce, id: options.id }), {
      status: off ? 403 : 404,
      ancestors: [],
      nonce,
      cache: "no-store",
    });
  }
}
