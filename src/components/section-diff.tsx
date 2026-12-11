import { ArrowRightLeft, Minus, Pencil, Plus } from "lucide-react";
import { summarizeChanges, wordDiff, type SectionChange } from "@/lib/sections";
import { cn } from "@/lib/utils";
import { getT } from "@/server/i18n";
import { Markdown } from "./markdown";

function InlineDiff({ before, after }: { before: string; after: string }) {
  return (
    <p className="text-[1rem] leading-7 whitespace-pre-wrap">
      {wordDiff(before, after).map((part, index) =>
        part.added ? (
          <ins key={index} className="diff-added">
            {part.value}
          </ins>
        ) : part.removed ? (
          <del key={index} className="diff-removed">
            {part.value}
          </del>
        ) : (
          <span key={index}>{part.value}</span>
        ),
      )}
    </p>
  );
}

const labels = {
  added: { text: "Added", icon: Plus, className: "border-primary-line bg-added-soft text-added" },
  removed: { text: "Removed", icon: Minus, className: "border-danger-line bg-removed-soft text-removed" },
  modified: { text: "Edited", icon: Pencil, className: "border-support-line bg-support-soft text-support-ink" },
  unchanged: { text: "Moved", icon: ArrowRightLeft, className: "border-line-strong bg-muted text-ink" },
} as const;

/** Tracked-changes view of a plan: only sections that changed, with word-level highlights. */
export async function SectionDiff({ changes, conflictIds = [] }: { changes: SectionChange[]; conflictIds?: string[] }) {
  const { t, tn } = await getT();
  const visible = changes.filter((change) => change.kind !== "unchanged" || change.moved);
  const summary = summarizeChanges(changes);
  const conflicts = new Set(conflictIds);

  if (visible.length === 0) return <p className="text-sm text-muted-foreground">{t("No changes.")}</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-semibold text-muted-foreground">
        {[
          summary.modified && tn(summary.modified, "{count} section edited", "{count} sections edited"),
          summary.added && tn(summary.added, "{count} section added", "{count} sections added"),
          summary.removed && tn(summary.removed, "{count} section removed", "{count} sections removed"),
          summary.moved && tn(summary.moved, "{count} section moved", "{count} sections moved"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {visible.map((change) => {
        const label = labels[change.kind];
        const title = change.after?.title ?? change.before?.title ?? "";
        return (
          <section
            key={change.id}
            className={cn("rounded-xl border bg-card", conflicts.has(change.id) ? "border-support-hover" : "border-line")}
          >
            <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
              <span
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-md border px-2 pt-px text-[0.8rem] leading-none font-bold [&_svg]:size-3",
                  label.className,
                )}
              >
                <label.icon aria-hidden /> {t(label.text)}
              </span>
              {change.titleChanged ? (
                <h3 className="text-[1.05rem] font-extrabold">
                  <del className="diff-removed px-0.5">{change.before?.title}</del>{" "}
                  <ins className="diff-added px-0.5">{change.after?.title}</ins>
                </h3>
              ) : (
                <h3 className="text-[1.05rem] font-extrabold">{title}</h3>
              )}
              {change.moved && change.kind !== "unchanged" ? <span className="text-xs text-muted-foreground">· {t("moved")}</span> : null}
              {conflicts.has(change.id) ? (
                <span className="text-sm font-bold text-support-ink sm:ml-auto">{t("Also changed in the current plan")}</span>
              ) : null}
            </header>
            <div className="px-4 py-3">
              {change.kind === "added" && change.after ? (
                <div className="rounded-lg bg-added-soft/60 px-3 py-2">
                  <Markdown>{change.after.body || `_(${t("empty")})_`}</Markdown>
                </div>
              ) : null}
              {change.kind === "removed" && change.before ? (
                <div className="rounded-lg bg-removed-soft/60 px-3 py-2 opacity-80">
                  <Markdown>{change.before.body || `_(${t("empty")})_`}</Markdown>
                </div>
              ) : null}
              {change.kind === "modified" && change.bodyChanged ? (
                <InlineDiff before={change.before?.body ?? ""} after={change.after?.body ?? ""} />
              ) : null}
              {change.kind === "modified" && !change.bodyChanged ? (
                <p className="text-sm text-muted-foreground">{t("Only the title changed.")}</p>
              ) : null}
              {change.kind === "unchanged" ? <p className="text-sm text-muted-foreground">{t("Moved to a new position.")}</p> : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
