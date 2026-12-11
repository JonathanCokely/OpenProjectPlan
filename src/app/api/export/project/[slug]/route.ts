import { auditCsv, exportContactsCsv, exportProject, getProjectActivity } from "@/server/domain";
import { csvDownload, errorResponse, jsonDownload } from "@/server/http/downloads";
import { getCtx } from "@/server/session";

// Downloads from a project's settings and contacts pages:
//   /api/export/project/<slug>               everything, as JSON (owners and organization admins)
//   /api/export/project/<slug>?contacts=1    the same, with the contact list
//   /api/export/project/<slug>?format=contacts   contacts as CSV (maintainers and up)
//   /api/export/project/<slug>?format=activity   the activity log as CSV (maintainers and up)
export async function GET(request: Request, context: RouteContext<"/api/export/project/[slug]">) {
  const { slug } = await context.params;
  const query = new URL(request.url).searchParams;
  try {
    const ctx = await getCtx();
    if (ctx.actor?.via !== "web" || ctx.actor.isGuest) return new Response("Sign in to download.", { status: 401 });
    const format = query.get("format");
    if (format === "contacts") {
      const { filename, csv } = await exportContactsCsv(ctx, slug);
      return csvDownload(filename, csv);
    }
    if (format === "activity") {
      const { project, events } = await getProjectActivity(ctx, slug, { limit: 5000 });
      return csvDownload(`${project.slug}-activity-${new Date().toISOString().slice(0, 10)}.csv`, auditCsv(events));
    }
    const { filename, data } = await exportProject(ctx, slug, { includeContacts: query.get("contacts") === "1" });
    return jsonDownload(filename, data);
  } catch (error) {
    return errorResponse(error);
  }
}
