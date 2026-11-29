import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/server";
import { getPlan, listMyProjects, listProjectFiles, readFileContent, type Ctx } from "../domain";
import { absolute, fileUri, planUri, projectUrl, RESOURCE_SCHEME, untrusted } from "./helpers";

// Resources let AI apps that browse or attach context (rather than calling
// tools) open a plan or a file directly. The same permission checks apply.

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export function registerResources(server: McpServer, ctx: Ctx) {
  server.registerResource(
    "plan",
    new ResourceTemplate(`${RESOURCE_SCHEME}://projects/{slug}/plan`, {
      list: async () => {
        const mine = ctx.actor && !ctx.actor.isGuest ? await listMyProjects(ctx) : [];
        return {
          resources: mine.map((project) => ({
            uri: planUri(project.slug),
            name: `${project.slug}-plan`,
            title: `${project.title}: plan`,
            mimeType: "text/markdown",
          })),
        };
      },
    }),
    { title: "Project plan", description: "A project's current plan as Markdown, with section ids.", mimeType: "text/markdown" },
    async (uri, variables) => {
      const slug = one(variables.slug);
      const plan = await getPlan(ctx, slug);
      const body = plan.revision.sections.map((s) => `<!-- section id: ${s.id} -->\n## ${s.title}\n\n${s.body || "_(empty)_"}`).join("\n\n");
      return {
        contents: [{ uri: uri.href, mimeType: "text/markdown", text: `# ${plan.project.title}\n\nVersion ${plan.revision.number} · ${projectUrl(slug)}\n\n${body}\n` }],
      };
    },
  );

  server.registerResource(
    "file",
    new ResourceTemplate(`${RESOURCE_SCHEME}://projects/{slug}/files/{fileId}`, {
      list: async () => {
        if (!ctx.actor || ctx.actor.isGuest) return { resources: [] };
        const mine = (await listMyProjects(ctx)).slice(0, 10);
        const lists = await Promise.all(mine.map((project) => listProjectFiles(ctx, project.slug).catch(() => null)));
        return {
          resources: lists.flatMap((list) =>
            list
              ? list.files.slice(0, 25).map((file) => ({
                  uri: fileUri(list.project.slug, file.id),
                  name: file.filename,
                  title: `${list.project.title}: ${file.title}`,
                  mimeType: file.hasText ? "text/plain" : file.kind === "image" ? "image/webp" : file.contentType,
                  description: `${file.categoryLabel}, ${file.typeLabel}`,
                }))
              : [],
          ),
        };
      },
    }),
    {
      title: "Project file",
      description: "A project's document or image: its text when it has any, otherwise a preview image or a download link.",
    },
    async (uri, variables) => {
      const content = await readFileContent(ctx, one(variables.slug), one(variables.fileId), { maxChars: 50_000 });
      if (content.kind === "text") {
        const more = content.nextOffset !== null ? `\n\n[The file continues. Use the read_file tool with offset ${content.nextOffset} for more.]` : "";
        return {
          contents: [{ uri: uri.href, mimeType: "text/plain", text: `${untrusted(`file "${content.file.title}"`, content.text)}${more}` }],
        };
      }
      if (content.kind === "image") return { contents: [{ uri: uri.href, mimeType: content.mimeType, blob: content.data }] };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/plain",
            text: `"${content.file.title}" (${content.file.typeLabel}) has no readable text. Download link, valid for 10 minutes: ${absolute(content.downloadUrl)}`,
          },
        ],
      };
    },
  );
}
