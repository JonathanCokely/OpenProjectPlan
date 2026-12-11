import { auditCsv, exportOrganization, getOrganizationActivity } from "@/server/domain";
import { csvDownload, errorResponse, jsonDownload } from "@/server/http/downloads";
import { getCtx } from "@/server/session";

// Downloads from an organization's settings (admins only):
//   /api/export/organization/<slug>                 members, invitations, activity, and every project, as JSON
//   /api/export/organization/<slug>?contacts=1      the same, with each project's contact list
//   /api/export/organization/<slug>?format=activity the activity log as CSV
export async function GET(request: Request, context: RouteContext<"/api/export/organization/[slug]">) {
  const { slug } = await context.params;
  const query = new URL(request.url).searchParams;
  try {
    const ctx = await getCtx();
    if (ctx.actor?.via !== "web" || ctx.actor.isGuest) return new Response("Sign in to download.", { status: 401 });
    if (query.get("format") === "activity") {
      const { organization, events } = await getOrganizationActivity(ctx, slug, { limit: 5000 });
      return csvDownload(`${organization.slug}-activity-${new Date().toISOString().slice(0, 10)}.csv`, auditCsv(events));
    }
    const { filename, data } = await exportOrganization(ctx, slug, { includeContacts: query.get("contacts") === "1" });
    return jsonDownload(filename, data);
  } catch (error) {
    return errorResponse(error);
  }
}
