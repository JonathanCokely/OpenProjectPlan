// Better Auth is loaded on the first request rather than when this module is imported:
// in development, Next.js also loads dynamic routes in a helper process (to look for
// static params), where starting Better Auth would try to open the embedded database.
const handler = async (request: Request) => {
  const { auth } = await import("@/server/auth");
  return auth.handler(request);
};

export const GET = handler;
export const POST = handler;
