// Waits for a sent transaction through Latch's own endpoint. Wallets confirm through Solana's public
// endpoint, which often times out after the transaction has already landed.

export class TransactionFailed extends Error {
  constructor() {
    super("The transaction failed on chain, so nothing changed.");
  }
}

export class NotConfirmedYet extends Error {
  constructor() {
    super("The transaction was sent but is not confirmed yet.");
  }
}

type Status = "pending" | "confirmed" | "failed";

export async function waitForConfirmation(
  signature: string,
  { timeoutMs = 60_000, intervalMs = 1_500, read = readStatus }: { timeoutMs?: number; intervalMs?: number; read?: (s: string) => Promise<Status> } = {},
): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    let status: Status = "pending";
    try {
      status = await read(signature);
    } catch {
      // A missed read is just another wait.
    }
    if (status === "confirmed") return;
    if (status === "failed") throw new TransactionFailed();
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new NotConfirmedYet();
}

async function readStatus(signature: string): Promise<Status> {
  const response = await fetch("/api/tx", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ signature }),
  });
  if (!response.ok) return "pending";
  const { status } = (await response.json()) as { status: Status };
  return status;
}
