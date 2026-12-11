import { Suspense } from "react";
import { SignInForm } from "@/components/auth-forms";
import { Skeleton } from "@/components/ui/card";
import { getT, titleMetadata } from "@/server/i18n";

export const generateMetadata = ({ params }: PageProps<"/[lang]/sign-in">) => titleMetadata(params, "Sign in");

export default async function SignInPage() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-md px-4 py-8 sm:py-14">
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Welcome back")}</h1>
      <p className="mt-2 text-lg text-muted-foreground">{t("Sign in to propose changes, review proposals, and manage your projects.")}</p>
      <div className="mt-6 rounded-xl border border-line bg-card p-5 sm:mt-8 sm:p-6">
        <Suspense fallback={<Skeleton className="h-64" />}>
          <SignInForm />
        </Suspense>
      </div>
    </div>
  );
}
