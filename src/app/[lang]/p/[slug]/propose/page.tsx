import { Suspense } from "react";
import { ProposalForm, SignInPrompt } from "@/components/forms";
import { Skeleton } from "@/components/ui/card";
import { createProposalAction } from "@/server/actions/plan-actions";
import { getPlan } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/propose">) => titleMetadata(params, "Propose a change");

export default function ProposePage({ params }: PageProps<"/[lang]/p/[slug]/propose">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <Propose params={params} />
      </Suspense>
    </div>
  );
}

async function Propose({ params }: { params: PageProps<"/[lang]/p/[slug]/propose">["params"] }) {
  const { slug } = await params;
  const { t } = await getT();
  const ctx = await getCtx();
  const plan = await loadOrNotFound(getPlan(ctx, slug));

  if (!ctx.actor || ctx.actor.isGuest) {
    return (
      <SignInPrompt next={`/p/${slug}/propose`}>
        {t("Create a free account to propose changes to “{title}”. Your name appears on your proposal.", { title: plan.project.title })}
      </SignInPrompt>
    );
  }

  return (
    <>
      <div className="mb-6">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">{t("Propose a change")}</h2>
        <p className="mt-1 text-muted-foreground">
          {t(
            "You're editing a copy of version {number}. The owner reviews your changes and can merge them, adjust them, or explain why not.",
            { number: plan.head.number },
          )}
        </p>
      </div>
      <ProposalForm action={createProposalAction.bind(null, slug)} sections={plan.head.sections} baseRevisionId={plan.head.id} />
    </>
  );
}
