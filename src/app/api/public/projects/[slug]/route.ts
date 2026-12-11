import { embedAllowedFor, embedSnippets } from "@/lib/embed";
import { getEmbedData, isDomainError } from "@/server/domain";
import { anonymousCtx, requestLocale } from "@/server/embed/http";
import { env } from "@/server/env";

// A public project's summary as JSON, for sites that build their own display:
//   GET /api/public/projects/<slug>?lang=es
// The same information as the embedded card, for projects whose owners allow embedding.
// Browsers on other sites may read it (CORS) unless the owners limited embedding to
// certain sites; then only those sites may.
function cors(request: Request, domains: readonly string[]): Record<string, string> {
  // The language can come from Accept-Language, so caches must keep languages apart.
  const vary = { Vary: "Origin, Accept-Language" };
  if (domains.length === 0) return { ...vary, "Access-Control-Allow-Origin": "*" };
  const origin = request.headers.get("origin");
  return embedAllowedFor(origin, domains) && origin ? { ...vary, "Access-Control-Allow-Origin": origin } : vary;
}

export async function GET(request: Request, context: RouteContext<"/api/public/projects/[slug]">) {
  const { slug } = await context.params;
  const locale = requestLocale(request);
  try {
    const data = await getEmbedData(anonymousCtx(request), slug, locale);
    const { script, iframe, iframeUrl, projectUrl } = embedSnippets(env.appUrl, data, { lang: locale });
    const usd = (cents: number | null) => (cents === null ? null : Math.round(cents) / 100);
    return Response.json(
      {
        slug: data.slug,
        url: projectUrl,
        locale,
        title: data.title,
        summary: data.summary,
        writtenIn: data.language,
        translated: data.translated,
        stage: data.stage,
        category: data.category,
        neighborhood: data.neighborhood,
        city: data.city,
        organization: data.organization ? { name: data.organization.name, url: `${env.appUrl}/o/${data.organization.slug}` } : null,
        ledBy: data.organization?.name ?? data.ownerName,
        support: {
          supporters: data.support.supporters,
          pledgedUsd: usd(data.support.pledgedCents),
          fundingGoalUsd: usd(data.support.fundingGoalCents),
          volunteerHours: data.support.volunteerHours,
          openProposals: data.support.openProposals,
          note: "Pledges are promises, not collected money.",
        },
        roadmap: data.roadmap,
        image: data.image ? { url: new URL(data.image.path, env.appUrl).toString(), alt: data.image.alt, width: data.image.width, height: data.image.height } : null,
        acceptsContacts: data.contactEnabled,
        updatedAt: data.updatedAt.toISOString(),
        embed: { url: iframeUrl, script, iframe },
      },
      { headers: { ...cors(request, data.embedDomains), "Cache-Control": "public, max-age=60, s-maxage=120, stale-while-revalidate=600" } },
    );
  } catch (error) {
    if (!isDomainError(error)) throw error;
    return Response.json({ error: "Not found" }, { status: 404, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } });
  }
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Max-Age": "86400" },
  });
}
