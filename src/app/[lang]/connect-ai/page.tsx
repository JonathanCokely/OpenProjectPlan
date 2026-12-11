import { Bot, Languages, ShieldCheck, ShieldOff } from "lucide-react";
import { siteConfig } from "@/lib/site";
import { env } from "@/server/env";
import { getT, titleMetadata } from "@/server/i18n";

const mcpResource = `${env.appUrl}/api/mcp`;

export const generateMetadata = ({ params }: PageProps<"/[lang]/connect-ai">) => titleMetadata(params, "Connect your AI");

export default async function ConnectAiPage() {
  const { t } = await getT();

  const toolGroups: Array<{ heading: string; tools: Array<[string, string]> }> = [
    {
      heading: t("Find and read"),
      tools: [
        ["search_projects / list_my_projects", t("Find public projects, or list the ones you belong to (including private ones).")],
        ["get_project", t("A project's overview: stage, support, roadmap, policy tracker, details, and files.")],
        ["get_plan / get_plan_history", t("The full plan with section ids, and every earlier version, in English or Spanish.")],
        ["get_roadmap", t("Milestones, tasks, and the permits and decisions the project depends on.")],
        ["get_discussion / list_proposals / get_proposal", t("What neighbors are saying, and exactly what each proposal changes.")],
        ["list_files / read_file", t("Supporting documents and images: reads PDFs, Word, and text files, and looks at photos.")],
        ["list_taxonomy / list_organizations / get_organization", t("The categories, stages, and neighborhoods projects use, and the groups that run them.")],
      ],
    },
    {
      heading: t("Reports and dashboards"),
      tools: [
        ["get_project_metrics", t("One project's numbers, with week-by-week activity, ready to chart.")],
        ["get_portfolio_metrics", t("All of your projects side by side.")],
        ["get_community_metrics", t("Public projects by neighborhood, category, and stage.")],
      ],
    },
    {
      heading: t("Contribute (a person reviews everything)"),
      tools: [
        ["propose_amendment", t("File a proposed change to a plan.")],
        ["add_comment", t("Comment on a project or a proposal.")],
        ["save_document", t("Save a report, funding request, or summary it wrote to the project's files.")],
        ["upload_file / create_upload_link", t("Add a file, small or large, to the project's files.")],
      ],
    },
  ];

  const prompts: Array<[string, string]> = [
    ["funding_request", t("Drafts a grant application or sponsorship ask from the plan and the support it has.")],
    ["status_report", t("Summarizes progress for neighbors, officials, funders, or the team.")],
    ["project_dashboard", t("Builds a dashboard for one project, or all of yours.")],
    ["review_plan", t("Reviews a plan's gaps and risks, then files the fixes you agree with.")],
    ["neighborhood_brief", t("A one-page summary of a neighborhood's projects for a meeting.")],
  ];

  const examples = [
    t("Draft a funding request for our pocket park to the city's neighborhood grant program, and save it to the project."),
    t("Make a dashboard of all my projects."),
    t("Read the traffic study in the project's files and propose an update to the Location and site section."),
    t("Which projects in {neighborhood} need volunteers?", { neighborhood: siteConfig.region.neighborhoods[0] }),
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <span className="flex size-12 items-center justify-center rounded-xl bg-agent-soft text-agent">
        <Bot className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Connect your AI assistant")}</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        {t(
          "{site} has an MCP server. Connect it to Claude, ChatGPT, or any app that supports remote MCP servers, and your assistant can research projects with you, build reports and dashboards from their numbers, write funding requests, and draft proposals and documents for you to submit.",
          { site: siteConfig.name },
        )}
      </p>

      <h2 className="mt-10 text-xl font-extrabold">{t("1. Add this server URL to your AI app")}</h2>
      <code translate="no" className="mt-3 block rounded-xl border border-line bg-card px-4 py-3 font-mono text-[0.95rem] break-all select-all">
        {mcpResource}
      </code>
      <p className="mt-2 text-sm text-muted-foreground">
        {t("In Claude, open Settings → Connectors → Add custom connector. Other apps call it a remote MCP server or connector.")}
      </p>

      <h2 className="mt-8 text-xl font-extrabold">{t("2. Sign in and approve")}</h2>
      <p className="mt-2 text-muted-foreground">
        {t("Your AI app sends you here to sign in and approve access. It acts as you, and can only see what you can see.")}
      </p>

      <h2 className="mt-8 text-xl font-extrabold">{t("Things to ask")}</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {examples.map((example) => (
          <li key={example} className="rounded-xl border border-line bg-card px-4 py-3 text-[0.95rem]">
            “{example}”
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-xl font-extrabold">{t("What your assistant can do")}</h2>
      {toolGroups.map((group) => (
        <section key={group.heading} className="mt-4">
          <h3 className="text-[1.05rem] font-bold">{group.heading}</h3>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line bg-card">
            {group.tools.map(([name, description]) => (
              <li key={name} className="px-4 py-3.5 sm:px-5">
                <code translate="no" className="font-mono text-sm font-semibold break-words">
                  {name}
                </code>
                <p className="mt-0.5 text-[0.95rem] text-muted-foreground">{description}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <h2 className="mt-8 text-xl font-extrabold">{t("Ready-made prompts")}</h2>
      <p className="mt-1 text-muted-foreground">{t("Many AI apps list these as shortcuts (in Claude, type / or use the + menu).")}</p>
      <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-card">
        {prompts.map(([name, description]) => (
          <li key={name} className="px-4 py-3.5 sm:px-5">
            <code translate="no" className="font-mono text-sm font-semibold break-words">
              {name}
            </code>
            <p className="mt-0.5 text-[0.95rem] text-muted-foreground">{description}</p>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-col gap-3">
        <div className="flex gap-3 rounded-xl border border-primary-line bg-primary-soft px-4 py-4 sm:px-5">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <p className="text-[0.95rem]">
            {t(
              "Agents never change a plan or share a file directly. Everything they write is labeled as AI-made, and every proposed change and file waits for the project's maintainers to review it.",
            )}
          </p>
        </div>
        <div className="flex gap-3 rounded-xl border border-line bg-card px-4 py-4 sm:px-5">
          <ShieldOff className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
          <p className="text-[0.95rem]">
            {t(
              "Project owners decide whether AI agents may read and suggest, only read, or not see their project at all. Contact information neighbors share with organizers is never available to agents.",
            )}
          </p>
        </div>
        <div className="flex gap-3 rounded-xl border border-line bg-card px-4 py-4 sm:px-5">
          <Languages className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
          <p className="text-[0.95rem]">
            {t("Ask in English or Spanish. Your assistant can read plans in either language using the site's AI translations.")}
          </p>
        </div>
      </div>
    </div>
  );
}
