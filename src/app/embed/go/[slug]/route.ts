import { after } from "next/server";
import { isLocale } from "@/lib/i18n/locales";
import { db } from "@/server/db";
import { findEmbeddableProject, recordEmbedEvent } from "@/server/domain";
import { anonymousCtx, countable, siteParam } from "@/server/embed/http";
import { env } from "@/server/env";

// Links in an embedded card go through here, so owners can see how many people clicked
// through from each site. Then on to the project, in the card's language.
//   /embed/go/<slug>?to=plan|support|involved&lang=es
export async function GET(request: Request, context: RouteContext<"/embed/go/[slug]">) {
  const { slug } = await context.params;
  const query = new URL(request.url).searchParams;
  const lang = query.get("lang");
  const to = query.get("to");
  const path = `${isLocale(lang) ? `/${lang}` : ""}/p/${encodeURIComponent(slug)}`;
  const target = new URL(to === "involved" ? `${path}?involved=1#get-involved` : path, env.appUrl);
  const project = await findEmbeddableProject(anonymousCtx(request), slug);
  if (project && countable(request)) {
    const site = siteParam(query.get("site"));
    after(() => recordEmbedEvent(db, project.id, site, "click"));
  }
  return new Response(null, { status: 302, headers: { Location: target.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
