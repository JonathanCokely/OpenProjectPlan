import { embedSnippets, EMBED_START_HEIGHT, projectFromUrl } from "@/lib/embed";
import { siteConfig } from "@/lib/site";
import { getEmbedData, isDomainError } from "@/server/domain";
import { anonymousCtx, requestLocale } from "@/server/embed/http";
import { env } from "@/server/env";

// oEmbed (https://oembed.com): paste a project link into WordPress, Ghost, Discourse, and
// other tools that support it, and they show the project card. Project pages advertise
// this endpoint with a <link rel="alternate" type="application/json+oembed"> tag.
//   /api/oembed?url=https://<this site>/p/<slug>&maxwidth=600&format=json
const CORS = { "Access-Control-Allow-Origin": "*" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if ((params.get("format") ?? "json") !== "json") return new Response("Only JSON is supported.", { status: 501, headers: CORS });
  const target = projectFromUrl(params.get("url"), env.appUrl);
  if (!target) return new Response("Not found", { status: 404, headers: CORS });
  const locale = target.lang ?? requestLocale(request);
  try {
    const data = await getEmbedData(anonymousCtx(request), target.slug, locale);
    const width = upTo(params.get("maxwidth"), 560);
    const height = upTo(params.get("maxheight"), EMBED_START_HEIGHT.card);
    const { iframe, projectUrl } = embedSnippets(env.appUrl, data, { lang: target.lang });
    const html = iframe.replace('width="560"', `width="${width}"`).replace(`height="${EMBED_START_HEIGHT.card}"`, `height="${height}"`);
    const image = data.image?.width && data.image.height ? data.image : null;
    return Response.json(
      {
        version: "1.0",
        type: "rich",
        provider_name: siteConfig.name,
        provider_url: env.appUrl,
        title: data.title,
        author_name: data.organization?.name ?? data.ownerName,
        author_url: data.organization ? `${env.appUrl}/o/${data.organization.slug}` : projectUrl,
        html,
        width,
        height,
        ...(image ? { thumbnail_url: new URL(image.path, env.appUrl).toString(), thumbnail_width: image.width, thumbnail_height: image.height } : {}),
        cache_age: 3600,
      },
      // Without a language in the link, the title follows the browser's language.
      { headers: { ...CORS, "Cache-Control": "public, max-age=300", Vary: "Accept-Language" } },
    );
  } catch (error) {
    if (!isDomainError(error)) throw error;
    // Private, missing, and not-embeddable projects all look the same from outside.
    return new Response("Not found", { status: 404, headers: CORS });
  }
}

/** The size a consumer asked for (maxwidth, maxheight), never more than `limit`. */
function upTo(value: string | null, limit: number): number {
  const requested = Math.floor(Number(value));
  return requested > 0 ? Math.min(requested, limit) : limit;
}
