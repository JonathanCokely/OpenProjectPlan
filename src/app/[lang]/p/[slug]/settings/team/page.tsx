import { Suspense } from "react";
import { InvitationForm, MemberTable, RevokeInvitationButton } from "@/components/settings-forms";
import { Skeleton } from "@/components/ui/card";
import { MEMBER_ROLE_LABELS, MEMBER_ROLES } from "@/lib/constants";
import {
  changeProjectMemberRoleAction,
  createInvitationAction,
  removeProjectMemberAction,
  revokeInvitationAction,
} from "@/server/actions/team-actions";
import { listInvitations, listProjectMembers, permissionsFor } from "@/server/domain";
import { env } from "@/server/env";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/settings/team">) => titleMetadata(params, "Team");

export default function TeamPage({ params }: PageProps<"/[lang]/p/[slug]/settings/team">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Team params={params} />
    </Suspense>
  );
}

async function Team({ params }: { params: PageProps<"/[lang]/p/[slug]/settings/team">["params"] }) {
  const { slug } = await params;
  const { t, date } = await getT();
  const actor = await requireMember(`/p/${slug}/settings/team`);
  const ctx = await getCtx();
  const { members, access, organizationId } = await loadOrNotFound(listProjectMembers(ctx, slug)).then((loaded) => ({
    ...loaded,
    organizationId: loaded.project.organizationId,
  }));
  const canAdminister = permissionsFor(ctx.actor, access).canAdminister;
  const invitations = canAdminister ? await listInvitations(ctx, { projectSlug: slug }) : [];
  const assignable = MEMBER_ROLES.filter((role) => role !== "owner");
  const target = `project:${slug}`;

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="team-title">
        <h2 id="team-title" className="text-2xl font-extrabold tracking-tight">
          {t("Team")}
        </h2>
        <p className="mt-1 mb-5 max-w-2xl text-muted-foreground">
          {t("Maintainers edit the plan, review proposals and files, and run the roadmap. Contributors can see the project even when it's private and suggest changes.")}
          {organizationId ? ` ${t("The organization's owners and admins manage this project too.")}` : ""}
        </p>
        <MemberTable
          members={members.map((member) => ({ userId: member.userId, name: member.name, email: canAdminister ? member.email : null, role: member.role }))}
          roles={assignable}
          kind="project"
          currentUserId={actor.userId}
          canManage={canAdminister}
          changeRole={changeProjectMemberRoleAction.bind(null, slug)}
          remove={removeProjectMemberAction.bind(null, slug)}
        />
      </section>

      {canAdminister ? (
        <section aria-labelledby="invite-title">
          <h2 id="invite-title" className="text-xl font-extrabold">
            {t("Invite people")}
          </h2>
          <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
            {t("Make a link and send it however you like: email, text, or a flyer. Whoever opens it signs in or creates an account, then joins the team.")}
          </p>
          <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
            <InvitationForm action={createInvitationAction.bind(null, target)} roles={assignable} kind="project" appUrl={env.appUrl} />
          </div>
          {invitations.length > 0 ? (
            <>
              <h3 className="mt-6 mb-2 text-lg font-extrabold">{t("Open invitation links")}</h3>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1 basis-56 text-[0.95rem]">
                      <p className="font-bold">
                        {t(MEMBER_ROLE_LABELS[invitation.role as keyof typeof MEMBER_ROLE_LABELS] ?? invitation.role)}
                        {invitation.email ? ` · ${invitation.email}` : ` · ${t("anyone with the link")}`}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {t("Made by {name}. Works until {date}.", { name: invitation.createdByName, date: date(invitation.expiresAt) })}
                      </p>
                    </div>
                    <RevokeInvitationButton action={revokeInvitationAction.bind(null, target, invitation.id)} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
