import { eq, sql } from "drizzle-orm";
import type { Database } from "../db";
import { comments, pledges, projectContacts, votes } from "../db/schema";

/**
 * When a guest (anonymous session) creates a real account, keep everything
 * they did as a guest: comments, pledges, upvotes, and contact info they shared move to the new user.
 */
export async function transferGuestActivity(db: Database, guestUserId: string, newUserId: string) {
  if (guestUserId === newUserId) return;
  await db.transaction(async (tx) => {
    await tx.update(comments).set({ authorId: newUserId }).where(eq(comments.authorId, guestUserId));
    await tx.update(pledges).set({ userId: newUserId }).where(eq(pledges.userId, guestUserId));
    await tx.update(projectContacts).set({ userId: newUserId }).where(eq(projectContacts.userId, guestUserId));
    await tx.execute(sql`
      insert into ${votes} (project_id, user_id, created_at)
      select project_id, ${newUserId}, created_at from ${votes} where user_id = ${guestUserId}
      on conflict do nothing
    `);
    await tx.delete(votes).where(eq(votes.userId, guestUserId));
  });
}
