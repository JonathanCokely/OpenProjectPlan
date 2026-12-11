import { Suspense } from "react";
import { SignUpForm } from "@/components/auth-forms";
import { Skeleton } from "@/components/ui/card";
import { getT, titleMetadata } from "@/server/i18n";

export const generateMetadata = ({ params }: PageProps<"/[lang]/sign-up">) => titleMetadata(params, "Create account");

export default async function SignUpPage() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-md px-4 py-8 sm:py-14">
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Create your free account")}</h1>
      <p className="mt-2 text-lg text-muted-foreground">
        {t("Start a project, or help improve one in your neighborhood. Anything you did as a guest comes with you.")}
      </p>
      <div className="mt-6 rounded-xl border border-line bg-card p-5 sm:mt-8 sm:p-6">
        <Suspense fallback={<Skeleton className="h-80" />}>
          <SignUpForm />
        </Suspense>
      </div>
    </div>
  );
}
