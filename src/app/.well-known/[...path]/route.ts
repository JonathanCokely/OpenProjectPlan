import { auth } from "@/server/auth";

// OAuth discovery documents for MCP clients (RFC 8414 authorization server
// metadata, RFC 9728 protected resource metadata). Better Auth serves them;
// this forwards the root /.well-known/* paths to it.
export async function GET(request: Request) {
  const response = await auth.handler(request);
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET");
  return new Response(response.body, { status: response.status, headers });
}
