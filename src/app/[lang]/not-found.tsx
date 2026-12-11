import Link from "next/link";
import { StreetSign } from "@/components/brand";
import { buttonClass } from "@/components/ui/button";
import { getT } from "@/server/i18n";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center sm:py-24">
      <StreetSign className="text-xl" note={t("Page not found")}>
        {t("Dead End")}
      </StreetSign>
      <h1 className="mt-6 text-[2rem] leading-tight font-extrabold tracking-tight text-balance sm:text-4xl">{t("We couldn't find that page")}</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        {t("The project may be private, or the link may be wrong. If it's private, sign in with an account that has access.")}
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/#projects" className={buttonClass({ size: "lg" })}>
          {t("Browse projects")}
        </Link>
        <Link href="/sign-in" className={buttonClass({ variant: "outline", size: "lg" })}>
          {t("Sign in")}
        </Link>
      </div>
    </div>
  );
}
