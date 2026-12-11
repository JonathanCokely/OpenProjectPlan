import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Markdown } from "@/components/markdown";
import { SectionDiff } from "@/components/section-diff";
import { Skeleton } from "@/components/ui/card";
import { revisionMessage } from "@/lib/i18n/messages";
import { getRevisionChanges } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/history/[rev]">) => titleMetadata(params, "Plan version");

export default function RevisionPage({ params }: PageProps<"/[lang]/p/[slug]/history/[rev]">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Revision params={params} />
      </Suspense>
    </div>
  );
}

async function Revision({ params }: { params: PageProps<"/[lang]/p/[slug]/history/[rev]">["params"] }) {
  const { slug, rev } = await params;
  const { t, date } = await getT();
  const number = Number(rev);
  if (!Number.isInteger(number) || number < 1) notFound();
  const data = await loadOrNotFound(getRevisionChanges(await getCtx(), slug, number));
  const { revision } = data;

  return (
    <>
      <Link href={`/p/${slug}/history`} className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-bold text-muted-foreground hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> {t("All versions")}
      </Link>
      <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
        {t("Version {number}: {message}", { number: revision.number, message: revisionMessage(t, revision.message) })}
      </h2>
      <p className="mt-1 text-muted-foreground">
        {t(data.isHead ? "By {name} on {date}. This is the current version." : "By {name} on {date}.", {
          name: data.author?.isGuest ? t("Guest") : data.author?.name?.trim() || t("Someone"),
          date: date(revision.createdAt),
        })}
      </p>

      <section className="mt-8" aria-labelledby="what-changed">
        <h3 id="what-changed" className="text-xl font-extrabold">
          {data.parent ? t("What changed since version {number}", { number: data.parent.number }) : t("The first version")}
        </h3>
        <div className="mt-4">
          {data.parent ? (
            <SectionDiff changes={data.changes} />
          ) : (
            <p className="text-sm text-muted-foreground">{t("This is where the plan started.")}</p>
          )}
        </div>
      </section>

      <details className="mt-10 rounded-xl border border-line bg-card">
        <summary className="flex min-h-14 cursor-pointer items-center px-4 py-3 font-bold sm:px-5">
          {t("Read the full plan as of version {number}", { number: revision.number })}
        </summary>
        <div className="divide-y divide-line border-t border-line">
          {revision.sections.map((section) => (
            <section key={section.id} className="px-4 py-5 sm:px-5">
              <h4 className="text-lg font-extrabold">{section.title}</h4>
              <Markdown className="mt-2">{section.body || `_${t("Not written yet.")}_`}</Markdown>
            </section>
          ))}
        </div>
      </details>
    </>
  );
}
