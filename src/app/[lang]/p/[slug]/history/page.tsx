import { GitMerge, Pencil } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AgentBadge } from "@/components/badges";
import { Skeleton } from "@/components/ui/card";
import { revisionMessage } from "@/lib/i18n/messages";
import { listRevisions } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/history">) => titleMetadata(params, "History");

export default function HistoryPage({ params }: PageProps<"/[lang]/p/[slug]/history">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <History params={params} />
      </Suspense>
    </div>
  );
}

async function History({ params }: { params: PageProps<"/[lang]/p/[slug]/history">["params"] }) {
  const { slug } = await params;
  const { t, rich, date } = await getT();
  const { revisions } = await loadOrNotFound(listRevisions(await getCtx(), slug));
  return (
    <>
      <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">{t("Plan history")}</h2>
      <p className="mt-1 max-w-2xl text-muted-foreground">{t("Every saved version of the plan. Nothing is ever lost.")}</p>
      <ol className="mt-6 flex flex-col">
        {revisions.map((revision, index) => (
          <li key={revision.id} className="relative flex gap-3 pb-4 sm:gap-4 sm:pb-5">
            {index < revisions.length - 1 ? <span aria-hidden className="absolute top-10 bottom-0 left-[19px] w-0.5 bg-line-strong" /> : null}
            <span
              className={
                revision.proposalNumber
                  ? "z-10 flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-white"
                  : "z-10 flex size-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-card text-muted-foreground"
              }
            >
              {revision.proposalNumber ? <GitMerge className="size-[1.1rem]" aria-hidden /> : <Pencil className="size-[1.1rem]" aria-hidden />}
            </span>
            <div className="min-w-0 flex-1 rounded-xl border border-line bg-card px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/p/${slug}/history/${revision.number}`} className="text-[1.05rem] font-extrabold hover:text-primary hover:underline">
                  {revisionMessage(t, revision.message)}
                </Link>
                {revision.proposalOrigin === "agent" ? <AgentBadge /> : null}
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("Version {number}, by {name} on {date}", {
                  number: revision.number,
                  name: revision.authorIsGuest ? t("Guest") : revision.authorName?.trim() || t("Someone"),
                  date: date(revision.createdAt),
                })}
                {revision.proposalNumber
                  ? rich(
                      ". From <link>proposal #{number}</link>",
                      {
                        link: (chunks) => (
                          <Link href={`/p/${slug}/proposals/${revision.proposalNumber}`} className="font-bold text-primary hover:underline">
                            {chunks}
                          </Link>
                        ),
                      },
                      { number: revision.proposalNumber },
                    )
                  : null}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
