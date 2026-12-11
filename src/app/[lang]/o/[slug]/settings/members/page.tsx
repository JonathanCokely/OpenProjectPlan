import { Suspense } from "react";
import { InvitationForm, MemberTable, RevokeInvitationButton } from "@/components/settings-forms";
import { Skeleton } from "@/components/ui/card";
import { ORG_ROLE_HINTS, ORG_ROLE_LABELS, ORG_ROLES, type OrgRole } from "@/lib/constants";
import { changeOrgMemberRoleAction, removeOrgMemberAction } from "@/server/actions/org-actions";
import { createInvitationAction, revokeInvitationAction } from "@/server/actions/team-actions";
import { listInvitations, listOrganizationMembers } from "@/server/domain";
import { env } from "@/server/env";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/o/[slug]/settings/members">) => titleMetadata(params, "Members");

export default function OrganizationMembersPage({ params }: PageProps<"/[lang]/o/[slug]/settings/members">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Members params={params} />
    </Suspense>
  );
}

async function Members({ params }: { params: PageProps<"/[lang]/o/[slug]/settings/members">["params"] }) {
  const { slug } = await params;
  const { t, date } = await getT();
  const actor = await requireMember(`/o/${slug}/settings/members`);
  const ctx = await getCtx();
  const { members, permissions, role } = await loadOrNotFound(listOrganizationMembers(ctx, slug));
  const invitations = permissions.canManage ? await listInvitations(ctx, { organizationSlug: slug }) : [];
  // Only owners (and site admins) hand out the owner role.
  const assignable = ORG_ROLES.filter((r) => r !== "owner" || role === "owner" || actor.isSiteAdmin);
  const target = `org:${slug}`;

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="members-title">
        <h2 id="members-title" className="text-2xl font-extrabold tracking-tight">
          {t("Members")}
        </h2>
        <dl className="mt-2 mb-5 grid gap-2 text-[0.95rem] sm:grid-cols-3">
          {ORG_ROLES.map((r) => (
            <div key={r}>
              <dt className="font-bold">{t(ORG_ROLE_LABELS[r])}</dt>
              <dd className="text-sm text-muted-foreground">{t(ORG_ROLE_HINTS[r])}</dd>
            </div>
          ))}
        </dl>
        <MemberTable
          members={members.map((member) => ({ userId: member.userId, name: member.name, email: member.email, role: member.role as OrgRole }))}
          roles={assignable}
          kind="organization"
          currentUserId={actor.userId}
          canManage={permissions.canManage}
          changeRole={changeOrgMemberRoleAction.bind(null, slug)}
          remove={removeOrgMemberAction.bind(null, slug)}
        />
      </section>

      {permissions.canManage ? (
        <section aria-labelledby="org-invite-title">
          <h2 id="org-invite-title" className="text-xl font-extrabold">
            {t("Invite people")}
          </h2>
          <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
            {t("Make a link and send it however you like: email, text, or a flyer. Whoever opens it signs in or creates an account, then joins.")}
          </p>
          <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
            <InvitationForm action={createInvitationAction.bind(null, target)} roles={assignable} kind="organization" appUrl={env.appUrl} />
          </div>
          {invitations.length > 0 ? (
            <>
              <h3 className="mt-6 mb-2 text-lg font-extrabold">{t("Open invitation links")}</h3>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                    <div className="min-w-0 flex-1 basis-56 text-[0.95rem]">
                      <p className="font-bold">
                        {t(ORG_ROLE_LABELS[invitation.role as OrgRole] ?? invitation.role)}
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
