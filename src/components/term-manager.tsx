import { EmptyState } from "@/components/ui/card";
import { TERM_KINDS, type TermKind } from "@/lib/constants";
import { createTermAction, mergeTermAction, reviewTermAction, updateTermAction } from "@/server/actions/admin-actions";
import { listTermsForAdmin, type Term } from "@/server/domain";
import { getT } from "@/server/i18n";
import { getCtx } from "@/server/session";
import { NewTermForm, TermRow, type AdminTerm } from "./term-forms";

const PLURAL_KIND_LABELS: Record<TermKind, string> = {
  category: "Categories",
  stage: "Stages",
  neighborhood: "Neighborhoods",
  detail: "Detail fields",
};

function toAdminTerm(term: Term & { projectCount: number }): AdminTerm {
  return {
    id: term.id,
    kind: term.kind,
    key: term.key,
    label: term.label,
    labelEs: term.labels?.es ?? "",
    status: term.status,
    builtIn: term.builtIn,
    tone: (term.tone as AdminTerm["tone"]) ?? null,
    icon: (term.icon as AdminTerm["icon"]) ?? null,
    fieldType: (term.fieldType as AdminTerm["fieldType"]) ?? null,
    options: term.options ?? [],
    description: term.description,
    position: term.position,
    projectCount: term.projectCount,
  };
}

/**
 * The lists people pick from when they create a project: everyone's lists (site admins,
 * `organizationId` null) or an organization's own (its admins).
 */
export async function TermManager({ organizationId }: { organizationId: string | null }) {
  const { t } = await getT();
  const terms = (await listTermsForAdmin(await getCtx(), { organizationId })).map(toAdminTerm);
  const pending = terms.filter((term) => term.status === "pending");
  const row = (term: AdminTerm) => (
    <TermRow
      key={term.id}
      term={term}
      mergeTargets={terms.filter((other) => other.kind === term.kind && other.id !== term.id && other.status === "approved")}
      update={updateTermAction.bind(null, term.id)}
      review={reviewTermAction.bind(null, term.id)}
      merge={mergeTermAction.bind(null, term.id)}
    />
  );

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="pending-terms">
        <h2 id="pending-terms" className="text-xl font-extrabold sm:text-2xl">
          {t("Waiting for approval")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {t(
            "Names people added while creating or editing a project. Their project uses it already; approving adds it to everyone's list. If it duplicates one that exists, merge it instead.",
          )}
        </p>
        {pending.length === 0 ? (
          <EmptyState title={t("Nothing to review.")} />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-info-line bg-card">{pending.map(row)}</ul>
        )}
      </section>

      {TERM_KINDS.map((kind) => {
        const listed = terms.filter((term) => term.kind === kind && term.status === "approved");
        const declined = terms.filter((term) => term.kind === kind && term.status === "rejected");
        return (
          <section key={kind} aria-labelledby={`terms-${kind}`}>
            <h2 id={`terms-${kind}`} className="text-xl font-extrabold">
              {t(PLURAL_KIND_LABELS[kind])}
            </h2>
            {listed.length === 0 ? (
              <p className="mt-2 text-[0.95rem] text-muted-foreground">{t("None yet.")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">{listed.map(row)}</ul>
            )}
            {declined.length > 0 ? (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-bold text-muted-foreground hover:text-ink">
                  {t("Off the list ({count})", { count: declined.length })}
                </summary>
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">{declined.map(row)}</ul>
              </details>
            ) : null}
          </section>
        );
      })}

      <section aria-labelledby="add-term">
        <h2 id="add-term" className="text-xl font-extrabold">
          {t("Add to a list")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {organizationId
            ? t("Added here, it's offered on this organization's projects only.")
            : t("Added here, it's offered to everyone right away.")}
        </p>
        <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <NewTermForm action={createTermAction.bind(null, organizationId)} />
        </div>
      </section>
    </div>
  );
}
