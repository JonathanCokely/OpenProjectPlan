import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SavePlanForm } from "@/components/forms";
import { Skeleton } from "@/components/ui/card";
import { savePlanAction } from "@/server/actions/plan-actions";
import { getPlan, permissionsFor } from "@/server/domain";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Edit plan" };

export default function EditPlanPage({ params }: PageProps<"/p/[slug]/edit">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <Editor params={params} />
      </Suspense>
    </div>
  );
}

async function Editor({ params }: { params: PageProps<"/p/[slug]/edit">["params"] }) {
  const { slug } = await params;
  await requireMember(`/p/${slug}/edit`);
  const ctx = await getCtx();
  const plan = await loadOrNotFound(getPlan(ctx, slug));
  if (!permissionsFor(ctx.actor, plan.access).canEditPlan) redirect(`/p/${slug}/propose`);

  return (
    <>
      <div className="mb-6">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">Edit the plan</h2>
        <p className="mt-1 text-muted-foreground">
          Saving creates version {plan.head.number + 1}. Every earlier version stays in the{" "}
          <Link href={`/p/${slug}/history`} className="font-bold text-primary hover:underline">
            history
          </Link>
          .
        </p>
      </div>
      <SavePlanForm action={savePlanAction.bind(null, slug)} sections={plan.head.sections} baseRevisionId={plan.head.id} />
    </>
  );
}
