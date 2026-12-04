"use client";

import { isAddress } from "@solana/kit";
import { useState } from "react";
import { SendNote, useSend } from "@/components/use-send";
import { useWallet } from "@/components/wallet";
import { api, ApiError } from "@/lib/client/api";
import { lamportsToSolInput, sol, solToLamports } from "@/lib/client/format";
import { maxWithdrawLamports, verifyWithdrawTransaction, WITHDRAW_FEE_LAMPORTS } from "@/lib/solana/withdraw";
import { Group, Pill, Row, Section } from "./ui";
import type { Account, Loadable } from "./use-profile-data";

const smallButton = "h-9 rounded-full bg-card px-3.5 text-sm font-medium text-ink hover:bg-line disabled:opacity-60";
const primaryButton =
  "h-11 rounded-full bg-ink px-5 text-[15px] font-medium text-paper transition-[background-color,transform] duration-200 ease-out hover:bg-ink-hover active:scale-[.98] disabled:cursor-not-allowed disabled:bg-disabled disabled:text-muted motion-reduce:transition-none";
const inputClass =
  "h-12 w-full rounded-[14px] bg-card px-4 text-[15px] text-ink outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-forest";

// Only for a Latch (Privy) wallet. Wallet apps such as Phantom have their own security and send screens.
export function SecuritySection() {
  const wallet = useWallet();
  const [state, setState] = useState<"idle" | "working" | "confirm-remove" | "error">("idle");
  if (!wallet.embedded) return null;

  const act = (work: () => Promise<void>) => {
    setState("working");
    work().then(
      () => setState("idle"),
      () => setState("error"),
    );
  };

  return (
    <Section
      title="Security"
      description="Protect this wallet with an authenticator app, such as Google Authenticator or 1Password. Once it is on, Privy asks for its 6 digit code before you send, latch or unlatch."
    >
      <Group>
        <Row
          label={
            <span className="flex items-center gap-2">
              Authenticator app <Pill tone={wallet.authenticatorOn ? "mint" : "amber"}>{wallet.authenticatorOn ? "On" : "Off"}</Pill>
            </span>
          }
          detail={
            state === "error" ? (
              <span role="alert" className="text-amber-ink">
                That did not finish. Nothing changed. Please try again.
              </span>
            ) : state === "confirm-remove" ? (
              <span className="text-amber-ink">Without it, anyone who gets into your email could move your SOL. Remove it?</span>
            ) : wallet.authenticatorOn ? (
              "Codes are checked by Privy, which holds this wallet's key for you."
            ) : (
              "Needed before you can send SOL out of this wallet."
            )
          }
        >
          {wallet.authenticatorOn ? (
            state === "confirm-remove" ? (
              <>
                <button type="button" onClick={() => setState("idle")} className={smallButton}>
                  Keep it
                </button>
                <button type="button" onClick={() => act(wallet.removeAuthenticator)} className={smallButton}>
                  Remove
                </button>
              </>
            ) : (
              <button type="button" disabled={state === "working"} onClick={() => setState("confirm-remove")} className={smallButton}>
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
              className={smallButton}
            >
              Set up
            </button>
          )}
        </Row>
      </Group>
    </Section>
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
        <div className="rounded-[20px] bg-amber px-5 py-4 text-[15px] text-amber-ink">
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
    <Section title="Send SOL" description="Move SOL from this wallet to another address, such as an exchange or a wallet app.">
      <div className="rounded-[24px] bg-paper p-5 shadow-card sm:p-7">
        {review ? (
          <>
            <h3 className="text-[15px] font-medium">Check before you send</h3>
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
                <button type="button" onClick={startOver} className={`mt-4 w-full ${primaryButton}`}>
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
                <button type="button" onClick={startOver} className={`mt-4 w-full ${primaryButton}`}>
                  Start over
                </button>
              </>
            ) : (
              <>
                <p className="mt-4 text-[13px] text-muted">Privy will ask for your authenticator code to approve this.</p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
                  <button type="button" onClick={() => confirm(review)} disabled={send.locked} className={`sm:flex-1 ${primaryButton}`}>
                    {send.state.status === "working" ? send.state.label : "Send"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      send.reset();
                      setReview(null);
                    }}
                    disabled={send.busy}
                    className="h-11 rounded-full bg-card px-5 text-[15px] font-medium text-ink hover:bg-line disabled:opacity-60 sm:flex-1"
                  >
                    Back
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
          >
            <label htmlFor="send-to" className="text-[13px] font-medium text-muted">
              To address
            </label>
            <input
              id="send-to"
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
              placeholder="Solana address"
              autoComplete="off"
              spellCheck={false}
              className={`tabular mt-1.5 ${inputClass}`}
              aria-invalid={destination.trim() !== "" && !destinationValid}
            />
            {destination.trim() !== "" && !destinationValid && (
              <p className="mt-1.5 text-[13px] text-amber-ink">That is not a Solana address.</p>
            )}

            <div className="mt-4 flex items-end justify-between gap-3">
              <label htmlFor="send-amount" className="text-[13px] font-medium text-muted">
                Amount (SOL)
              </label>
              {max !== null && (
                <span className="tabular text-[13px] text-muted">Up to {sol(max, 6)} SOL</span>
              )}
            </div>
            <div className="mt-1.5 flex gap-2">
              <input
                id="send-amount"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                inputMode="decimal"
                placeholder="0.0"
                autoComplete="off"
                className={`tabular ${inputClass}`}
              />
              <button
                type="button"
                onClick={() => max !== null && setAmount(lamportsToSolInput(max))}
                disabled={max === null || max === 0n}
                className="h-12 flex-none rounded-[14px] bg-card px-4 text-sm font-medium text-ink hover:bg-line disabled:opacity-60"
              >
                Max
              </button>
            </div>

            {problem && (
              <p role="alert" className="mt-3 text-sm text-amber-ink">
                {problem}
              </p>
            )}
            <button type="submit" disabled={!canReview} className={`mt-5 w-full ${primaryButton}`}>
              {checking ? "Checking…" : "Review"}
            </button>
          </form>
        )}
      </div>
    </Section>
  );
}
