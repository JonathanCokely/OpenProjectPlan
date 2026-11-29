/* eslint-disable @next/next/no-img-element -- previews come from /files/<id>, which redirects to signed storage links */
import { ArrowLeft, Download, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AgentBadge } from "@/components/badges";
import { DeleteFileButton, FileDetailsForm, ReviewFileButtons } from "@/components/file-forms";
import { FileBadges, FileKindIcon, fileMeta } from "@/components/files";
import { Markdown } from "@/components/markdown";
import { buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/card";
import { fileExtension } from "@/lib/files";
import { displayName, formatDate } from "@/lib/format";
import { getProjectFile } from "@/server/domain";
import { getCtx, loadOrNotFound } from "@/server/session";

export const metadata: Metadata = { title: "File" };

const PREVIEW_CHARS = 20_000;

export default function FilePage({ params }: PageProps<"/p/[slug]/files/[fileId]">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <Suspense fallback={<Skeleton className="h-[60vh]" />}>
        <FileDetail params={params} />
      </Suspense>
    </div>
  );
}

async function FileDetail({ params }: { params: PageProps<"/p/[slug]/files/[fileId]">["params"] }) {
  const { slug, fileId } = await params;
  const data = await loadOrNotFound(getProjectFile(await getCtx(), slug, fileId), `/p/${slug}/files/${fileId}`);
  const { file, text, permissions, reviewerName } = data;
  const ext = fileExtension(file.filename);
  const preview = text ? (text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}…` : text) : null;

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link
          href={`/p/${slug}/files`}
          className="-ml-1 inline-flex min-h-10 items-center gap-1.5 rounded-md px-1 text-sm font-bold text-muted-foreground hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden /> All files
        </Link>
        <FileBadges file={file} className="mt-2" />
        <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-balance break-words sm:text-[1.9rem]">{file.title}</h2>
        <p className="mt-1 text-muted-foreground">
          {file.categoryLabel} · {fileMeta(file)}
        </p>
        {file.description ? <p className="mt-3 max-w-[65ch] text-[1.05rem] leading-relaxed whitespace-pre-line">{file.description}</p> : null}
      </div>

      {permissions.canReview ? (
        <div className="flex flex-col gap-3 rounded-xl border border-info-line bg-info-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <p className="text-[0.95rem]">
            <strong>{displayName(file.uploaderName)}</strong>
            {file.origin === "agent" ? " (through an AI agent)" : ""} suggested this file. Look it over, then share it on the project or decline it.
          </p>
          <ReviewFileButtons slug={slug} fileId={file.id} title={file.title} />
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-line bg-card">
        {file.kind === "image" ? (
          <a href={file.url} className="block bg-muted" target="_blank" rel="noopener noreferrer" aria-label={`${file.title}, full size`}>
            <img src={file.previewUrl ?? file.url} alt={file.description || file.title} className="mx-auto max-h-[75vh] w-auto object-contain" />
          </a>
        ) : file.kind === "pdf" ? (
          <>
            <iframe src={file.url} title={file.title} className="hidden h-[78vh] w-full border-0 sm:block" />
            <div className="flex flex-col items-center gap-3 px-4 py-10 text-center sm:hidden">
              <FileKindIcon kind="pdf" className="size-10 text-primary" />
              <a href={file.url} className={buttonClass({ size: "lg" })} target="_blank" rel="noopener noreferrer">
                Open the PDF
              </a>
            </div>
          </>
        ) : preview && ext === "md" ? (
          <div className="px-4 py-6 sm:px-7">
            <Markdown>{preview}</Markdown>
          </div>
        ) : preview ? (
          <div className="px-4 py-5 sm:px-6">
            {file.kind === "document" ? <p className="mb-3 text-sm font-semibold text-muted-foreground">Text from this document</p> : null}
            <pre className="max-h-[70vh] overflow-auto font-sans text-[0.95rem] leading-relaxed break-words whitespace-pre-wrap">{preview}</pre>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <FileKindIcon kind={file.kind} className="size-10 text-primary" />
            <p className="font-bold">{file.typeLabel}</p>
            <p className="text-sm text-muted-foreground">There&apos;s no preview for this kind of file. Download it to open it.</p>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <a href={`${file.url}?download=1`} className={buttonClass({ size: "lg", className: "w-full sm:w-auto" })}>
          <Download aria-hidden /> Download
        </a>
        {file.kind === "image" || file.kind === "pdf" ? (
          <a href={file.url} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "lg", variant: "outline", className: "w-full sm:w-auto" })}>
            <ExternalLink aria-hidden /> Open full size
          </a>
        ) : null}
      </div>

      <dl className="grid gap-x-8 gap-y-4 rounded-xl border border-line bg-card p-5 text-[0.95rem] sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-foreground">File</dt>
          <dd className="font-semibold break-all">{file.filename}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Added by</dt>
          <dd className="flex flex-wrap items-center gap-2 font-semibold">
            {displayName(file.uploaderName)} on {formatDate(file.createdAt)}
            {file.origin === "agent" ? <AgentBadge client={file.agentClient} /> : null}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Who can see it</dt>
          <dd className="font-semibold">
            {file.status === "pending"
              ? "The person who added it and the project's maintainers, until it's reviewed"
              : file.access === "members"
                ? "Project members only"
                : data.project.visibility === "private"
                  ? "Project members (the project is private)"
                  : "Everyone"}
          </dd>
        </div>
        {file.status === "active" && reviewerName && file.reviewedAt ? (
          <div>
            <dt className="text-sm text-muted-foreground">Shared by</dt>
            <dd className="font-semibold">
              {reviewerName} on {formatDate(file.reviewedAt)}
            </dd>
          </div>
        ) : null}
      </dl>

      {permissions.canEdit ? (
        <section aria-labelledby="edit-heading" className="rounded-xl border border-line bg-card p-4 sm:p-6">
          <h3 id="edit-heading" className="mb-4 text-lg font-extrabold">
            File details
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
          <DeleteFileButton slug={slug} fileId={file.id} title={file.title} label={permissions.canEdit ? "Delete file" : "Withdraw"} />
        </div>
      ) : null}
    </div>
  );
}
