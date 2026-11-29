import type { Metadata } from "next";
import { Suspense } from "react";
import { CreateProjectForm } from "@/components/forms";
import { Skeleton } from "@/components/ui/card";
import { createProjectAction } from "@/server/actions/project-actions";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Start a project" };

export default function NewProjectPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">Start a community project</h1>
      <p className="mt-2 text-lg text-muted-foreground">
        Give it a name and a short summary. You&apos;ll get a plan template with sections for the need, the solution,
        the budget, policy and permits, and more.
      </p>
      <div className="mt-6 rounded-xl border border-line bg-card p-4 sm:mt-8 sm:p-6">
        <Suspense fallback={<Skeleton className="h-96" />}>
          <NewProjectForm />
        </Suspense>
      </div>
    </div>
  );
}

async function NewProjectForm() {
  await requireMember("/projects/new");
  return <CreateProjectForm action={createProjectAction} />;
}
