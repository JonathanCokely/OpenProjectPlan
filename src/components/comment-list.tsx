import { Bot } from "lucide-react";
import type { CommentView } from "@/server/domain";
import { getT } from "@/server/i18n";
import { AgentBadge } from "./badges";
import { Markdown } from "./markdown";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

// Each neighbor keeps the same color everywhere. Hues are deliberately not skin
// tones, and violet is left out because it marks AI-made content.
const AVATAR_COLORS = ["bg-primary", "bg-info", "bg-[#0f6c78]", "bg-[#7a3e7a]", "bg-ink"];

function avatarColor(name: string) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function Avatar({ name, isGuest, isAgent }: { name: string; isGuest: boolean; isAgent: boolean }) {
  if (isAgent) {
    return (
      <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-agent-soft text-agent ring-1 ring-agent-line">
        <Bot className="size-5" />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={
        isGuest
          ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-muted pt-0.5 text-sm font-extrabold text-muted-foreground ring-1 ring-line-strong"
          : `flex size-10 shrink-0 items-center justify-center rounded-full pt-0.5 text-sm font-extrabold text-white ${avatarColor(name)}`
      }
    >
      {initials(name)}
    </span>
  );
}

export async function CommentList({ comments, empty }: { comments: CommentView[]; empty?: string }) {
  const { t, date } = await getT();
  if (comments.length === 0) return <p className="text-muted-foreground">{empty ?? t("No comments yet. Start the conversation.")}</p>;
  return (
    <ol className="flex flex-col gap-4">
      {comments.map((comment) => {
        const name = comment.authorIsGuest ? t("Guest") : comment.authorName?.trim() || t("Someone");
        return (
          <li key={comment.id} className="flex gap-3">
            <Avatar name={name} isGuest={Boolean(comment.authorIsGuest)} isAgent={comment.origin === "agent"} />
            <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm border border-line bg-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-extrabold">{name}</span>
                {comment.origin === "agent" ? <AgentBadge client={comment.agentClient} /> : null}
                <span className="text-muted-foreground">{date(comment.createdAt)}</span>
              </div>
              <Markdown className="mt-1.5 text-[1rem]">{comment.body}</Markdown>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
