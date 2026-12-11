import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SavePlanForm } from "@/components/forms";
import { Skeleton } from "@/components/ui/card";
import { savePlanAction } from "@/server/actions/plan-actions";
import { getPlan, permissionsFor } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/edit">) => titleMetadata(params, "Edit plan");

export default function EditPlanPage({ params }: PageProps<"/[lang]/p/[slug]/edit">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <Editor params={params} />
      </Suspense>
    </div>
  );
}

async function Editor({ params }: { params: PageProps<"/[lang]/p/[slug]/edit">["params"] }) {
  const { slug } = await params;
  const { t, rich } = await getT();
  await requireMember(`/p/${slug}/edit`);
  const ctx = await getCtx();
  const plan = await loadOrNotFound(getPlan(ctx, slug));
  if (!permissionsFor(ctx.actor, plan.access).canEditPlan) redirect(`/p/${slug}/propose`);

  return (
    <>
      <div className="mb-6">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">{t("Edit the plan")}</h2>
        <p className="mt-1 text-muted-foreground">
          {rich(
            "Saving creates version {number}. Every earlier version stays in the <link>history</link>.",
            {
              link: (chunks) => (
                <Link href={`/p/${slug}/history`} className="font-bold text-primary hover:underline">
                  {chunks}
                </Link>
              ),
            },
            { number: plan.head.number + 1 },
          )}
        </p>
      </div>
      <SavePlanForm action={savePlanAction.bind(null, slug)} sections={plan.head.sections} baseRevisionId={plan.head.id} />
    </>
  );
}
