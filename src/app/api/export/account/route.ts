import { exportMyData } from "@/server/domain";
import { errorResponse, jsonDownload } from "@/server/http/downloads";
import { getCtx } from "@/server/session";

// "Download my data" on the account page: the signed-in person's profile and everything they wrote.
export async function GET() {
  try {
    const ctx = await getCtx();
    if (ctx.actor?.via !== "web" || ctx.actor.isGuest) return new Response("Sign in to download.", { status: 401 });
    const { filename, data } = await exportMyData(ctx);
    return jsonDownload(filename, data);
  } catch (error) {
    return errorResponse(error);
  }
}
