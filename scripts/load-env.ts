// Loads .env.local, then .env, the way `next dev` does, so scripts work on the same
// database as the app. Variables already set in the shell win, so
// `DATABASE_URL= npm run seed` still means "use the embedded database".
// Import this first in a script, before anything that reads process.env.
import fs from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (fs.existsSync(file)) process.loadEnvFile(file);
}
