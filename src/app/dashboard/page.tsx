import type { Metadata } from "next";
import { Plus } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AgentBadge, ProposalStatusBadge } from "@/components/badges";
import { ProjectCard } from "@/components/project-card";
import { buttonClass } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { listFilesToReview, listMyProjects, listProposalsForActor } from "@/server/domain";
import { getCtx, requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Dashboard />
      </Suspense>
    </div>
  );
}

type ProposalRow = Awaited<ReturnType<typeof listProposalsForActor>>["authored"][number];

function ProposalList({ proposals, empty }: { proposals: ProposalRow[]; empty: string }) {
  if (proposals.length === 0) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
      {proposals.map((proposal) => (
        <li key={proposal.id}>
          <Link
            href={`/p/${proposal.projectSlug}/proposals/${proposal.number}`}
            className="flex flex-col gap-1.5 px-4 py-4 hover:bg-paper focus-visible:-outline-offset-4 sm:px-5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <ProposalStatusBadge status={proposal.status} />
              {proposal.origin === "agent" ? <AgentBadge client={proposal.agentClient} /> : null}
            </div>
            <span className="text-[1.05rem] leading-snug font-extrabold">{proposal.title}</span>
            <p className="text-sm text-muted-foreground">
              {proposal.projectTitle}, proposal #{proposal.number} by {proposal.authorName} on {formatDate(proposal.createdAt)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function Dashboard() {
  const actor = await requireMember("/dashboard");
  const ctx = await getCtx();
  const [projects, proposals, files] = await Promise.all([listMyProjects(ctx), listProposalsForActor(ctx), listFilesToReview(ctx)]);

  return (
    <div className="flex flex-col gap-10 sm:gap-12">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">Welcome, {actor.name.split(" ")[0]}</h1>
          <p className="mt-1 text-muted-foreground">Your projects, and the proposals and files that need you.</p>
        </div>
        <Link href="/projects/new" className={buttonClass({ className: "w-full sm:w-auto" })}>
          <Plus aria-hidden /> Start a project
        </Link>
      </div>

      <section aria-labelledby="review-heading">
        <h2 id="review-heading" className="text-xl font-extrabold sm:text-2xl">
          Waiting for your review
        </h2>
        <div className="mt-4">
          <ProposalList proposals={proposals.toReview} empty="No proposals waiting on you." />
        </div>
        {files.length > 0 ? (
          <>
            <h3 className="mt-6 text-lg font-extrabold">Files to review</h3>
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {files.map((file) => (
                <li key={file.id}>
                  <Link
                    href={`/p/${file.projectSlug}/files/${file.id}`}
                    className="flex flex-col gap-1.5 px-4 py-4 hover:bg-paper focus-visible:-outline-offset-4 sm:px-5"
                  >
                    {file.origin === "agent" ? (
                      <div className="flex">
                        <AgentBadge client={file.agentClient} />
                      </div>
                    ) : null}
                    <span className="text-[1.05rem] leading-snug font-extrabold">{file.title}</span>
                    <p className="text-sm text-muted-foreground">
                      {file.projectTitle}, from {file.uploaderName} on {formatDate(file.createdAt)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>

      <section aria-labelledby="projects-heading">
        <h2 id="projects-heading" className="text-xl font-extrabold sm:text-2xl">
          Your projects
        </h2>
        {projects.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="You haven't started a project yet.">
              <Link href="/projects/new" className="font-bold text-primary underline-offset-4 hover:underline">
                Start one now
              </Link>
            </EmptyState>
          </div>
        ) : (
          <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <li key={project.id}>
                <ProjectCard project={project} role={project.role} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="authored-heading">
        <h2 id="authored-heading" className="text-xl font-extrabold sm:text-2xl">
          Your proposals
        </h2>
        <div className="mt-4">
          <ProposalList proposals={proposals.authored} empty="You haven't proposed any changes yet." />
        </div>
      </section>
    </div>
  );
}
