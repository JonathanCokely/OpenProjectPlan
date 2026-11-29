import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalForm, SignInPrompt } from "@/components/forms";
import { Skeleton } from "@/components/ui/card";
import { createProposalAction } from "@/server/actions/plan-actions";
import { getPlan } from "@/server/domain";
import { getCtx, loadOrNotFound } from "@/server/session";

export const metadata: Metadata = { title: "Propose a change" };

export default function ProposePage({ params }: PageProps<"/p/[slug]/propose">) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <Propose params={params} />
      </Suspense>
    </div>
  );
}

async function Propose({ params }: { params: PageProps<"/p/[slug]/propose">["params"] }) {
  const { slug } = await params;
  const ctx = await getCtx();
  const plan = await loadOrNotFound(getPlan(ctx, slug));

  if (!ctx.actor || ctx.actor.isGuest) {
    return (
      <SignInPrompt next={`/p/${slug}/propose`}>
        Create a free account to propose changes to “{plan.project.title}”. Your name appears on your proposal.
      </SignInPrompt>
    );
  }

  return (
    <>
      <div className="mb-6">
        <h2 className="text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">Propose a change</h2>
        <p className="mt-1 text-muted-foreground">
          You&apos;re editing a copy of version {plan.head.number}. The owner reviews your changes and can merge them,
          adjust them, or explain why not.
        </p>
      </div>
      <ProposalForm action={createProposalAction.bind(null, slug)} sections={plan.head.sections} baseRevisionId={plan.head.id} />
    </>
  );
}
