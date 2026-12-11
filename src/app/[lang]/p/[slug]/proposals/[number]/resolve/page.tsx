import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ResolveMergeForm } from "@/components/forms";
import { Skeleton } from "@/components/ui/card";
import { mergeWithEditsAction } from "@/server/actions/plan-actions";
import { getProposal } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/proposals/[number]/resolve">) => titleMetadata(params, "Edit and merge");

export default function ResolvePage({ params }: PageProps<"/[lang]/p/[slug]/proposals/[number]/resolve">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <Resolve params={params} />
      </Suspense>
    </div>
  );
}

async function Resolve({ params }: { params: PageProps<"/[lang]/p/[slug]/proposals/[number]/resolve">["params"] }) {
  const { slug, number: rawNumber } = await params;
  const { t } = await getT();
  const number = Number(rawNumber);
  if (!Number.isInteger(number) || number < 1) notFound();
  await requireMember(`/p/${slug}/proposals/${number}/resolve`);
  const data = await loadOrNotFound(getProposal(await getCtx(), slug, number));
  if (!data.permissions.canReview || data.proposal.status !== "open") redirect(`/p/${slug}/proposals/${number}`);
  const conflictIds = data.merge.conflicts.map((c) => c.id);

  return (
    <>
      <div className="mb-6">
        <Link
          href={`/p/${slug}/proposals/${number}`}
          className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-bold text-muted-foreground hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> {t("Back to proposal #{number}", { number })}
        </Link>
        <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">
          {t("Edit, then merge “{title}”", { title: data.proposal.title })}
        </h2>
        <p className="mt-1 text-muted-foreground">
          {t("This is the plan as it would look after merging. Adjust anything you like; the author will see that you merged it with edits.")}
          {conflictIds.length > 0
            ? ` ${t("Highlighted sections were changed on both sides: keep the right text and delete the ⚠ marker lines.")}`
            : ""}
        </p>
      </div>
      <ResolveMergeForm action={mergeWithEditsAction.bind(null, slug, number)} sections={data.merge.sections} conflictIds={conflictIds} />
    </>
  );
}
