"use client";

import { isAddress } from "@solana/kit";
import { useState } from "react";
import { SendNote, useSend } from "@/components/use-send";
import { useWallet } from "@/components/wallet";
import { api, ApiError } from "@/lib/client/api";
import { lamportsToSolInput, sol, solToLamports } from "@/lib/client/format";
import { maxWithdrawLamports, verifyWithdrawTransaction, WITHDRAW_FEE_LAMPORTS } from "@/lib/solana/withdraw";
import { btnInk, btnLine } from "../buttons";
import { Glyph, icons, Pill, profilePanel, Row, Section } from "./ui";
import type { Account, Loadable } from "./use-profile-data";

const inputClass =
  "h-[46px] w-full rounded-[14px] border border-line bg-card px-3.5 text-[15px] text-ink caret-forest outline-none transition-[border-color,background-color,box-shadow] duration-200 placeholder:text-[#8a897f] focus:border-forest focus:bg-paper focus:shadow-[0_0_0_4px_rgba(15,61,48,.08)]";
const fieldLabel = "text-[12.5px] text-muted";

// Only for a Latch (Privy) wallet. Wallet apps such as Phantom have their own security and send screens.
export function SecuritySection() {
  const wallet = useWallet();
  const [state, setState] = useState<"idle" | "working" | "confirm-remove" | "error">("idle");
  const act = (work: () => Promise<void>) => {
    setState("working");
    work().then(
      () => setState("idle"),
      () => setState("error"),
    );
  };

  return (
    <section aria-label="Security" className={`${profilePanel} divide-y divide-line [&>*:first-child]:pt-0`}>
        {wallet.embedded && (
        <Row
          icon={icons.phone}
          label="Authenticator"
          detail={
            state === "error" ? (
              <span role="alert" className="text-amber-ink">
                That did not finish. Nothing changed. Please try again.
              </span>
            ) : state === "confirm-remove" ? (
              <span className="text-amber-ink">Without it, anyone who gets into your email could move your SOL. Remove it?</span>
            ) : wallet.authenticatorOn ? (
              "Asked before any SOL leaves your wallet"
            ) : (
              "Needed before you can send SOL out of this wallet."
            )
          }
        >
          <Pill tone={wallet.authenticatorOn ? "mint" : "amber"}>{wallet.authenticatorOn ? "On" : "Off"}</Pill>
          {wallet.authenticatorOn ? (
            state === "confirm-remove" ? (
              <>
                <button type="button" onClick={() => setState("idle")} className={btnLine}>
                  Keep it
                </button>
                <button type="button" onClick={() => act(wallet.removeAuthenticator)} className={btnLine}>
                  Remove
                </button>
              </>
            ) : (
              <button type="button" disabled={state === "working"} onClick={() => setState("confirm-remove")} className={btnLine}>
                Remove
              </button>
            )
          ) : (
            // Privy's window may not settle its promise when closed, so the button never waits on it: On and
            // Off come from the account itself.
            <button
              type="button"
              onClick={() => {
                setState("idle");
                wallet.setUpAuthenticator().catch(() => setState("error"));
              }}
              className={btnLine}
            >
              Set up
            </button>
          )}
        </Row>
        )}
        <Row icon={icons.wallet} label="Only your wallet can withdraw" detail="Phoenix enforces it on chain">
          <Pill tone="mint">
            <Glyph className="size-[13px]">{icons.lock}</Glyph>
            On chain
          </Pill>
        </Row>
    </section>
  );
}

type Review = { destination: string; lamports: bigint; newAddress: boolean };

export function SendSection({ account, onSent }: { account: Loadable<Account>; onSent: () => void }) {
  const wallet = useWallet();
  const send = useSend(onSent);
  const [destination, setDestination] = useState("");
  const [amount, setAmount] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!wallet.embedded || !wallet.address) return null;
  const sender = wallet.address;

  if (!wallet.authenticatorOn) {
    return (
      <Section title="Send SOL" description="Move SOL from this wallet to another address, such as an exchange or a wallet app.">
        <div className="rounded-[16px] bg-amber px-5 py-4 text-[15px] text-amber-ink">
          Set up an authenticator app under Security to send SOL. Once it is on, sending needs its code as well as your
          email sign-in.
        </div>
      </Section>
    );
  }

  const walletLamports = account.status === "ready" ? BigInt(account.value.walletLamports) : null;
  const max = walletLamports === null ? null : maxWithdrawLamports(walletLamports);
  // A decimal comma, as many keyboards type it, reads the same as a dot.
  const lamports = solToLamports(amount.trim().replace(",", "."));
  const destinationValid = isAddress(destination.trim());
  const canReview = walletLamports !== null && destinationValid && lamports !== null && lamports > 0n && !checking;

  // The server checks the balance and the destination on chain before anything is shown to sign.
  const check = async () => {
    if (lamports === null) return;
    setChecking(true);
    setProblem(null);
    try {
      const built = await api.withdrawTransaction(sender, destination.trim(), lamports);
      setReview({ destination: destination.trim(), lamports, newAddress: built.newAddress });
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : "Could not check that. Nothing was sent. Try again.");
    } finally {
      setChecking(false);
    }
  };

  // Built again at send time so the transaction is fresh. The browser decodes it and only signs if it is
  // exactly the reviewed transfer, whatever the server sent back.
  const confirm = (approved: Review) =>
    send.run(async () => {
      const built = await api.withdrawTransaction(sender, approved.destination, approved.lamports);
      try {
        verifyWithdrawTransaction(built.transaction, sender, approved.destination, approved.lamports);
      } catch (error) {
        return { reason: error instanceof Error ? error.message : "The transaction did not match. Nothing was sent." };
      }
      return { transaction: built.transaction, walletPrompt: true };
    });

  const startOver = () => {
    send.reset();
    setReview(null);
    setDestination("");
    setAmount("");
  };

  return (
    <Section title="Send SOL" fill>
      <div className="flex flex-1 flex-col">
        {review ? (
          <>
            <h3 className="text-[15px] font-medium">Review send</h3>
            <p className="mt-1 text-sm text-muted">Check the address. Sends cannot be undone.</p>
            <dl className="mt-4 grid gap-3 text-[15px]">
              <div>
                <dt className="text-[13px] text-muted">To</dt>
                <dd className="tabular mt-0.5 break-all">{review.destination}</dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-line pt-3">
                <dt className="text-muted">Amount</dt>
                <dd className="tabular font-medium">{lamportsToSolInput(review.lamports)} SOL</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Network fee</dt>
                <dd className="tabular">{sol(WITHDRAW_FEE_LAMPORTS, 6)} SOL</dd>
              </div>
            </dl>
            {review.newAddress && (
              <p className="mt-3 rounded-[14px] bg-sky px-3.5 py-2.5 text-sm text-sky-ink">
                This address holds no SOL right now. Double check it: sends on Solana cannot be reversed.
              </p>
            )}
            {send.state.status === "done" ? (
              <>
                <SendNote state={send.state} done="Sent." />
                <button type="button" onClick={startOver} className={`mt-4 w-full ${btnInk}`}>
                  Send more
                </button>
              </>
            ) : send.state.status === "stopped" && send.state.signed ? (
              // It may have gone through. Offering Send again could send it twice, so only a fresh start is offered.
              <>
                <p role="alert" className="mt-4 rounded-[14px] bg-amber px-3.5 py-2.5 text-sm text-amber-ink">
                  We could not confirm this send. It may still go through. Check this wallet&apos;s activity on{" "}
                  <a href={`https://solscan.io/account/${sender}`} target="_blank" rel="noreferrer" className="font-medium underline underline-offset-2">
                    Solscan
                  </a>{" "}
                  before sending again.
                </p>
                <button type="button" onClick={startOver} className={`mt-4 w-full ${btnInk}`}>
                  Start over
                </button>
              </>
            ) : (
              <>
                <p className="mt-4 text-[13px] text-muted">Privy will ask for your authenticator code to approve this.</p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
                  <button type="button" onClick={() => confirm(review)} disabled={send.locked} className={`sm:flex-1 ${btnInk}`}>
                    {send.state.status === "working" ? send.state.label : "Send"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      send.reset();
                      setReview(null);
                    }}
                    disabled={send.busy}
                    className={`${btnLine} h-[50px] sm:flex-1`}
                  >
                    Not now
                  </button>
                </div>
                <SendNote state={send.state} done="Sent." />
              </>
            )}
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (canReview) void check();
            }}
            className="flex flex-1 flex-col"
          >
            <label htmlFor="send-to" className={fieldLabel}>
              To
            </label>
            <input
              id="send-to"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="Solana address"
              autoComplete="off"
              spellCheck={false}
              className={`tabular mt-1 ${inputClass}`}
              aria-invalid={destination.trim() !== "" && !destinationValid}
            />
            {destination.trim() !== "" && !destinationValid && (
              <p className="mt-1.5 text-[13px] text-amber-ink">That is not a Solana address.</p>
            )}

            <div className="mt-2.5 flex items-end justify-between gap-3">
              <label htmlFor="send-amount" className={fieldLabel}>
                Amount
              </label>
              {max !== null && (
                <span className="tabular text-[12.5px] text-muted">Up to {sol(max, 6)} SOL</span>
              )}
            </div>
            <div className="mt-1 flex gap-2">
              <input
                id="send-amount"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                inputMode="decimal"
                placeholder="0.00 SOL"
                autoComplete="off"
                className={`tabular ${inputClass}`}
              />
              <button
                type="button"
                onClick={() => max !== null && setAmount(lamportsToSolInput(max))}
                disabled={max === null || max === 0n}
                className={`${btnLine} h-[46px] flex-none`}
              >
                Max
              </button>
            </div>

            {problem && (
              <p role="alert" className="mt-3 text-sm text-amber-ink">
                {problem}
              </p>
            )}
            <div className="mt-auto pt-2.5">
              <button type="submit" disabled={!canReview} className={`w-full ${btnInk}`}>
                <Glyph>{icons.send}</Glyph>
                {checking ? "Checking…" : "Review"}
              </button>
            </div>
          </form>
        )}
      </div>
    </Section>
  );
}
