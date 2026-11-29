import { getFileDownloadUrl, isDomainError } from "@/server/domain";
import { getCtx } from "@/server/session";

// Every link to a file in the app points here. It checks that the visitor may
// see the file, then redirects to a short-lived signed link in private storage,
// so links in pages never expire and storage URLs are never public.
//   /files/<id>                    view in the browser (or download, for Office files)
//   /files/<id>?variant=thumbnail  the small preview image
//   /files/<id>?download=1         always download
export async function GET(request: Request, context: RouteContext<"/files/[id]">) {
  const { id } = await context.params;
  const query = new URL(request.url).searchParams;
  try {
    const { url } = await getFileDownloadUrl(await getCtx(), id, {
      variant: query.get("variant") === "thumbnail" ? "thumbnail" : "original",
      download: query.get("download") === "1",
    });
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        // Briefly reuse the same signed link, so images aren't fetched twice on one visit.
        "Cache-Control": "private, max-age=120",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    if (isDomainError(error)) {
      // Missing, private, and not-allowed all look the same from outside.
      if (error.code === "unavailable") return new Response("File storage isn't available right now.", { status: 503 });
      return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    }
    throw error;
  }
}
