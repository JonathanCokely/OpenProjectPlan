import { connectPglite, type Database } from "@/server/db";
import { user } from "@/server/db/schema";
import type { Actor, Ctx } from "@/server/domain";

/** A fresh in-memory Postgres (PGlite) with all migrations applied. */
export async function createTestDb() {
  const connection = connectPglite();
  await connection.migrate();
  return connection;
}

let counter = 0;

export async function createUser(db: Database, name: string, options: { guest?: boolean } = {}) {
  counter += 1;
  const id = `user_${counter}_${name.toLowerCase().replace(/\W+/g, "_")}`;
  await db.insert(user).values({
    id,
    name,
    email: `${id}@example.test`,
    emailVerified: false,
    isAnonymous: options.guest ?? false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

export function actor(userId: string, name: string, options: Partial<Actor> = {}): Actor {
  return { userId, name, isGuest: false, via: "web", ...options };
}

export function ctxFor(db: Database, who: Actor | null): Ctx {
  return { db, actor: who };
}
