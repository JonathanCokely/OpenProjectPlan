// OAuth discovery documents for MCP clients (RFC 8414 authorization server
// metadata, RFC 9728 protected resource metadata). Better Auth serves them;
// this forwards the root /.well-known/* paths to it.
// (Better Auth is loaded on first use; see src/app/api/auth/[...all]/route.ts.)
export async function GET(request: Request) {
  const { auth } = await import("@/server/auth");
  const response = await auth.handler(request);
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET");
  return new Response(response.body, { status: response.status, headers });
}
