// Runs once when the server starts. For local development with the embedded
// database (no DATABASE_URL), this applies migrations automatically.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ensureDatabaseReady } = await import("./server/db");
  await ensureDatabaseReady();
}
