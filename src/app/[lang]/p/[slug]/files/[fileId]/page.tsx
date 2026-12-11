/* eslint-disable @next/next/no-img-element -- previews come from /files/<id>, which redirects to signed storage links */
import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AgentBadge } from "@/components/badges";
import { DeleteFileButton, FileDetailsForm, ReviewFileButtons } from "@/components/file-forms";
import { FileBadges, FileKindIcon, fileMeta } from "@/components/files";
import { Markdown } from "@/components/markdown";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { fileExtension } from "@/lib/files";
import { getProjectFile } from "@/server/domain";
import { getT, titleMetadata } from "@/server/i18n";
import { getCtx, loadOrNotFound } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/p/[slug]/files/[fileId]">) => titleMetadata(params, "File");

const PREVIEW_CHARS = 20_000;

export default function FilePage({ params }: PageProps<"/[lang]/p/[slug]/files/[fileId]">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <FileDetail params={params} />
      </Suspense>
    </div>
  );
}

async function FileDetail({ params }: { params: PageProps<"/[lang]/p/[slug]/files/[fileId]">["params"] }) {
  const { slug, fileId } = await params;
  const translator = await getT();
  const { t, date } = translator;
  const data = await loadOrNotFound(getProjectFile(await getCtx(), slug, fileId), `/p/${slug}/files/${fileId}`);
  const { file, text, permissions, reviewerName } = data;
  const ext = fileExtension(file.filename);
  const preview = text ? (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text) : null;
  const uploader = file.uploaderName?.trim() || t("Someone");

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link
          href={`/p/${slug}/files`}
          className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-bold text-muted-foreground hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> {t("All files")}
        </Link>
        <FileBadges file={file} className="mt-2" />
        <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-balance break-words sm:text-[1.9rem]">{file.title}</h2>
        <p className="mt-1 text-muted-foreground">
          {t(file.categoryLabel)} · {fileMeta(file, translator)}
        </p>
        {file.description ? <p className="mt-3 max-w-[65ch] text-[1.05rem] leading-relaxed whitespace-pre-line">{file.description}</p> : null}
      </div>

      {permissions.canReview ? (
        <div className="flex flex-col gap-3 rounded-xl border border-info-line bg-info-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <p className="text-[0.95rem]">
            {translator.rich(
              file.origin === "agent"
                ? "<b>{name}</b> (through an AI agent) suggested this file. Look it over, then share it on the project or decline it."
                : "<b>{name}</b> suggested this file. Look it over, then share it on the project or decline it.",
              { b: (chunks) => <strong>{chunks}</strong> },
              { name: uploader },
            )}
          </p>
          <ReviewFileButtons slug={slug} fileId={file.id} title={file.title} />
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {file.kind === "image" ? (
          <a href={file.url} className="block bg-muted" target="_blank" rel="noopener noreferrer" aria-label={t("{title}, full size", { title: file.title })}>
            <img src={file.previewUrl ?? file.url} alt={file.description || file.title} className="mx-auto max-h-[75vh] w-auto object-contain" />
          </a>
        ) : file.kind === "pdf" ? (
          <>
            <iframe src={file.url} title={file.title} className="hidden h-[78vh] w-full border-0 sm:block" />
            <div className="flex flex-col items-center gap-3 px-4 py-10 text-center sm:hidden">
              <FileKindIcon kind="pdf" className="size-10 text-primary" />
              <a href={file.url} className={buttonClass({ size: "lg" })} target="_blank" rel="noopener noreferrer">
                {t("Open the PDF")}
              </a>
            </div>
          </>
        ) : preview && ext === "md" ? (
          <div className="px-4 py-6 sm:px-7">
            <Markdown>{preview}</Markdown>
          </div>
        ) : preview ? (
          <div className="px-4 py-5 sm:px-6">
            {file.kind === "document" ? <p className="mb-3 text-sm font-semibold text-muted-foreground">{t("Text from this document")}</p> : null}
            <pre className="max-h-[70vh] overflow-auto font-sans text-[0.95rem] leading-relaxed break-words whitespace-pre-wrap">{preview}</pre>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <FileKindIcon kind={file.kind} className="size-10 text-primary" />
            <p className="font-bold">{t(file.typeLabel)}</p>
            <p className="text-sm text-muted-foreground">{t("There's no preview for this kind of file. Download it to open it.")}</p>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <a href={`${file.url}?download=1`} className={buttonClass({ size: "lg", className: "w-full sm:w-auto" })}>
          <Download aria-hidden /> {t("Download")}
        </a>
        {file.kind === "image" || file.kind === "pdf" ? (
          <a href={file.url} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "lg", variant: "outline", className: "w-full sm:w-auto" })}>
            <ExternalLink aria-hidden /> {t("Open full size")}
          </a>
        ) : null}
      </div>

      <dl className="grid gap-x-8 gap-y-4 rounded-xl border border-line bg-card p-5 text-[0.95rem] sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-foreground">{t("File")}</dt>
          <dd className="font-semibold break-all">{file.filename}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("Added by")}</dt>
          <dd className="flex flex-wrap items-center gap-2 font-semibold">
            {t("{name} on {date}", { name: uploader, date: date(file.createdAt) })}
            {file.origin === "agent" ? <AgentBadge client={file.agentClient} /> : null}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">{t("Who can see it")}</dt>
          <dd className="font-semibold">
            {file.status === "pending"
              ? t("The person who added it and the project's maintainers, until it's reviewed")
              : file.access === "members"
                ? t("Project members only")
                : data.project.visibility === "private"
                  ? t("Project members (the project is private)")
                  : t("Everyone")}
          </dd>
        </div>
        {file.status === "active" && reviewerName && file.reviewedAt ? (
          <div>
            <dt className="text-sm text-muted-foreground">{t("Shared by")}</dt>
            <dd className="font-semibold">{t("{name} on {date}", { name: reviewerName, date: date(file.reviewedAt) })}</dd>
          </div>
        ) : null}
      </dl>

      {permissions.canEdit ? (
        <section aria-labelledby="edit-heading" className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <h3 id="edit-heading" className="mb-4 text-lg font-extrabold">
            {t("File details")}
          </h3>
          <FileDetailsForm
            slug={slug}
            fileId={file.id}
            isImage={file.kind === "image"}
            values={{ title: file.title, description: file.description, category: file.category, access: file.access }}
          />
        </section>
      ) : null}

      {permissions.canDelete ? (
        <div>
          <DeleteFileButton slug={slug} fileId={file.id} title={file.title} withdraw={!permissions.canEdit} />
        </div>
      ) : null}
    </div>
  );
}
