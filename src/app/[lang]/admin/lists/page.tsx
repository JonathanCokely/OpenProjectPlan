import { Suspense } from "react";
import { TermManager } from "@/components/term-manager";
import { Skeleton } from "@/components/ui/card";
import { titleMetadata } from "@/server/i18n";
import { requireSiteAdminPage } from "@/server/session";

export const generateMetadata = ({ params }: PageProps<"/[lang]/admin/lists">) => titleMetadata(params, "Lists");

export default function AdminListsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Lists />
    </Suspense>
  );
}

async function Lists() {
  await requireSiteAdminPage("/admin/lists");
  return <TermManager organizationId={null} />;
}
