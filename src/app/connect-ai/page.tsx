import { Bot, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/site";
import { env } from "@/server/env";

const mcpResource = `${env.appUrl}/api/mcp`;

export const metadata: Metadata = { title: "Connect your AI" };

const toolGroups: Array<{ heading: string; tools: Array<[string, string]> }> = [
  {
    heading: "Find and read",
    tools: [
      ["search_projects / list_my_projects", "Find public projects, or list the ones you belong to (including private ones)."],
      ["get_project", "A project's overview: stage, support, roadmap, policy tracker, and files."],
      ["get_plan / get_plan_history", "The full plan with section ids, and every earlier version."],
      ["get_roadmap", "Milestones, tasks, and the permits and decisions the project depends on."],
      ["get_discussion / list_proposals / get_proposal", "What neighbors are saying, and exactly what each proposal changes."],
      ["list_files / read_file", "Supporting documents and images: reads PDFs, Word, and text files, and looks at photos."],
    ],
  },
  {
    heading: "Reports and dashboards",
    tools: [
      ["get_project_metrics", "One project's numbers, with week-by-week activity, ready to chart."],
      ["get_portfolio_metrics", "All of your projects side by side."],
      ["get_community_metrics", "Public projects by neighborhood, category, and stage."],
    ],
  },
  {
    heading: "Contribute (a person reviews everything)",
    tools: [
      ["propose_amendment", "File a proposed change to a plan."],
      ["add_comment", "Comment on a project or a proposal."],
      ["save_document", "Save a report, funding request, or summary it wrote to the project's files."],
      ["upload_file / create_upload_link", "Add a file, small or large, to the project's files."],
    ],
  },
];

const prompts: Array<[string, string]> = [
  ["funding_request", "Drafts a grant application or sponsorship ask from the plan and the support it has."],
  ["status_report", "Summarizes progress for neighbors, officials, funders, or the team."],
  ["project_dashboard", "Builds a dashboard for one project, or all of yours."],
  ["review_plan", "Reviews a plan's gaps and risks, then files the fixes you agree with."],
  ["neighborhood_brief", "A one-page summary of a neighborhood's projects for a meeting."],
];

const examples = [
  "Draft a funding request for our pocket park to the city's neighborhood grant program, and save it to the project.",
  "Make a dashboard of all my projects.",
  "Read the traffic study in the project's files and propose an update to the Location and site section.",
  `Which projects in ${siteConfig.region.neighborhoods[0]} need volunteers?`,
];

export default function ConnectAiPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
      <span className="flex size-12 items-center justify-center rounded-xl bg-agent-soft text-agent">
        <Bot className="size-6" aria-hidden />
      </span>
      <h1 className="mt-4 text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">Connect your AI assistant</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        {siteConfig.name} has an MCP server. Connect it to Claude, ChatGPT, or any app that supports remote MCP servers, and
        your assistant can research projects with you, build reports and dashboards from their numbers, write funding requests,
        and draft proposals and documents for you to submit.
      </p>

      <h2 className="mt-10 text-xl font-extrabold">1. Add this server URL to your AI app</h2>
      <code translate="no" className="mt-3 block rounded-xl border border-line bg-card px-4 py-3 font-mono text-[0.95rem] break-all select-all">
        {mcpResource}
      </code>
      <p className="mt-2 text-sm text-muted-foreground">
        In Claude, open Settings → Connectors → Add custom connector. Other apps call it a remote MCP server or connector.
      </p>

      <h2 className="mt-8 text-xl font-extrabold">2. Sign in and approve</h2>
      <p className="mt-2 text-muted-foreground">
        Your AI app sends you here to sign in and approve access. It acts as you, and can only see what you can see.
      </p>

      <h2 className="mt-8 text-xl font-extrabold">Things to ask</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {examples.map((example) => (
          <li key={example} className="rounded-xl border border-line bg-card px-4 py-3 text-[0.95rem]">
            “{example}”
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-xl font-extrabold">What your assistant can do</h2>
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

      <h2 className="mt-8 text-xl font-extrabold">Ready-made prompts</h2>
      <p className="mt-1 text-muted-foreground">Many AI apps list these as shortcuts (in Claude, type / or use the + menu).</p>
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

      <div className="mt-8 flex gap-3 rounded-xl border border-primary-line bg-primary-soft px-4 py-4 sm:px-5">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <p className="text-[0.95rem]">
          Agents never change a plan or share a file directly. Everything they write is labeled as AI-made, and every proposed
          change and file waits for the project&apos;s maintainers to review it.
        </p>
      </div>
    </div>
  );
}
