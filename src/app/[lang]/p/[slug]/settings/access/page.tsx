import { Bot, Languages, Mail } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AgentAndTranslationForm, ContactSettingsForm, TranslateNowButton } from "@/components/settings-forms";
import { Skeleton } from "@/components/ui/card";
import { requestTranslationAction, updateProjectAccessAction } from "@/server/actions/project-actions";
import { getTranslationStatus, permissionsFor } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound, requireMember } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/settings/access">) => titleMetadata(params, "Access and languages");

export default function AccessPage({ params }: PageProps<"/[lang]/p/[slug]/settings/access">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Access params={params} />
    </Suspense>
  );
}

async function Access({ params }: { params: PageProps<"/[lang]/p/[slug]/settings/access">["params"] }) {
  const { slug } = await params;
  const { t, tn, dateTime, languageName } = await getT();
  await requireMember(`/p/${slug}/settings/access`);
  const ctx = await getCtx();
  const status = await loadOrNotFound(getTranslationStatus(ctx, slug));
  const { project, access } = status;
  const canAdminister = permissionsFor(ctx.actor, access).canAdminister;
  const action = updateProjectAccessAction.bind(null, slug);

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="agents-title">
        <h2 id="agents-title" className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <Bot className="size-6 text-agent" aria-hidden /> {t("AI agents and translation")}
        </h2>
        <p className="mt-1 mb-5 max-w-2xl text-muted-foreground">
          {t("Decide what AI apps connected to this site may do with this project, and whether an AI agent translates it.")}{" "}
          <Link href="/connect-ai" className="font-semibold text-primary underline-offset-4 hover:underline">
            {t("How AI agents connect")}
          </Link>
        </p>
        <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <AgentAndTranslationForm action={action} agentAccess={project.agentAccess} autoTranslate={project.autoTranslate} canAdminister={canAdminister} />
        </div>
      </section>

      <section aria-labelledby="languages-title">
        <h2 id="languages-title" className="flex items-center gap-2 text-xl font-extrabold">
          <Languages className="size-5 text-primary" aria-hidden /> {t("Translations")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {t("The plan is written in {language}. Visitors who read the site in another language see the AI translation, marked as one, with a link to the original.", {
            language: languageName(project.language),
          })}
        </p>
        {!project.autoTranslate ? (
          <p className="rounded-xl border border-line bg-muted px-4 py-3 text-[0.95rem]">{t("Automatic translation is off. Visitors see the plan as written.")}</p>
        ) : !status.configured ? (
          <p className="rounded-xl border border-line bg-muted px-4 py-3 text-[0.95rem]">
            {t("Translation isn't set up on this site yet. The site's administrator needs to add an Anthropic API key.")}
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {status.languages.map((language) => (
                <li key={language.locale} className="flex flex-col gap-1 px-4 py-3 sm:px-5">
                  <p className="font-bold">{languageName(language.locale)}</p>
                  <p className="text-[0.95rem] text-muted-foreground">
                    {language.running
                      ? t("Translating now…")
                      : language.missing === 0 && language.translatedAt
                        ? t("Up to date. Last translated {date}.", { date: dateTime(language.translatedAt) })
                        : language.status === "failed"
                          ? t("The last try didn't finish. It will try again soon.")
                          : tn(language.missing, "{count} part waiting to be translated.", "{count} parts waiting to be translated.")}
                  </p>
                  {language.model ? <p className="text-sm text-muted-foreground">{t("Translated by {model}", { model: language.model })}</p> : null}
                </li>
              ))}
            </ul>
            <TranslateNowButton action={requestTranslationAction.bind(null, slug)} />
          </div>
        )}
      </section>

      <section aria-labelledby="contact-title">
        <h2 id="contact-title" className="flex items-center gap-2 text-xl font-extrabold">
          <Mail className="size-5 text-primary" aria-hidden /> {t("Contact form")}
        </h2>
        <p className="mt-1 mb-4 max-w-2xl text-muted-foreground">
          {t("Neighbors, funders, and officials can leave their name and email or phone for the team. AI agents never see what they send.")}
        </p>
        <div className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <ContactSettingsForm action={action} enabled={project.contactEnabled} prompt={project.contactPrompt ?? ""} />
        </div>
      </section>
    </div>
  );
}
