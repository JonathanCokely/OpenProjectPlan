"use client";

import { HandHeart, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { ActionResult } from "@/server/actions/result";
import { PledgeForm, SupporterContactForm, VoteButton } from "./forms";
import { useT } from "./i18n-provider";
import { Button } from "./ui/button";

type FormAction = (previous: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/**
 * Phone-sized support controls that stay at the bottom of the screen while
 * someone reads the plan. Sticky, not fixed, so it comes to rest above the footer.
 * On wide screens the same actions live in the sidebar instead.
 */
export function SupportBar({
  voteAction,
  pledgeAction,
  votes,
  hasVoted,
  projectTitle,
  guest = false,
  contactAction,
}: {
  voteAction: () => Promise<ActionResult<{ voted: boolean; votes: number }>>;
  pledgeAction: FormAction;
  votes: number;
  hasVoted: boolean;
  projectTitle: string;
  /** A visitor without an account. */
  guest?: boolean;
  /** Set when the project takes contact details from visitors without an account. */
  contactAction?: FormAction;
}) {
  const { t } = useT();
  const sheetRef = useRef<HTMLDialogElement>(null);
  const contactSheetRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const contactTitleId = useId();
  // Each opening starts a fresh form.
  const [contactRound, setContactRound] = useState(0);

  function close() {
    sheetRef.current?.close();
  }

  function closeContact() {
    contactSheetRef.current?.close();
  }

  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-10 border-t border-line bg-card/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-16px_rgb(23_32_51/0.35)] backdrop-blur lg:hidden">
      <div className="flex gap-3">
        <VoteButton
          action={voteAction}
          votes={votes}
          hasVoted={hasVoted}
          compact
          className="flex-1"
          contactAction={contactAction}
          onVoted={() => {
            setContactRound((round) => round + 1);
            contactSheetRef.current?.showModal();
          }}
        />
        <Button variant="support" size="lg" className="flex-1 px-3" onClick={() => sheetRef.current?.showModal()}>
          <HandHeart aria-hidden /> {t("Pledge")}
        </Button>
      </div>

      <dialog
        ref={sheetRef}
        className="sheet"
        aria-labelledby={titleId}
        onClick={(event) => {
          // A tap on the dimmed backdrop lands on the dialog element itself.
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-card px-5 py-4">
          <div>
            <h2 id={titleId} className="text-xl font-extrabold">
              {t("Pledge money, time, or help")}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{projectTitle}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t("Close")}
            className="-mt-1.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-ink"
          >
            <X className="size-6" aria-hidden />
          </button>
        </div>
        <div className="px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <PledgeForm action={pledgeAction} guest={guest} collectContact={Boolean(contactAction)} />
        </div>
      </dialog>

      {contactAction ? (
        <dialog
          ref={contactSheetRef}
          className="sheet"
          aria-labelledby={contactTitleId}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeContact();
          }}
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line bg-card px-5 py-4">
            <div>
              <h2 id={contactTitleId} className="text-xl font-extrabold">
                {t("Thanks for your support!")}
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{projectTitle}</p>
            </div>
            <button
              type="button"
              onClick={closeContact}
              aria-label={t("Close")}
              className="-mt-1.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-ink"
            >
              <X className="size-6" aria-hidden />
            </button>
          </div>
          <div className="px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <SupporterContactForm
              key={contactRound}
              action={contactAction}
              onClose={closeContact}
              showHeading={false}
              className="border-0 p-0 sm:p-0"
            />
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
