"use client";

import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useT();
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center sm:py-24">
      <h1 className="text-[2rem] leading-tight font-extrabold tracking-tight sm:text-4xl">{t("Something went wrong")}</h1>
      <p className="mt-3 text-lg text-muted-foreground">{t("Try again. If it keeps happening, share the error code below with the site's team.")}</p>
      {error.digest ? <p className="mt-3 font-mono text-sm text-muted-foreground">{error.digest}</p> : null}
      <Button className="mt-8 w-full sm:w-auto" size="lg" onClick={reset}>
        {t("Try again")}
      </Button>
    </div>
  );
}
