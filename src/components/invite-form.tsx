"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/server/actions/result";
import { useT } from "./i18n-provider";
import { Button } from "./ui/button";
import { FormMessage } from "./ui/form";

export function AcceptInvitationButton({ action, label }: { action: () => Promise<ActionResult>; label: string }) {
  const { t } = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <Button size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start" onClick={() => startTransition(async () => setResult(await action()))}>
        {pending ? t("Joining…") : label}
      </Button>
      <FormMessage result={result} />
    </div>
  );
}
