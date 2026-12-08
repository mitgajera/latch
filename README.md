# Latch

**Lock the dollar value of your SOL. Keep the SOL.**

Latch lets SOL holders stop riding the price for a while without selling. Pick an amount, press Latch, and that SOL holds its dollar value until you unlatch, whichever way SOL moves. It earns every hour while latched, and prediction markets tell Latch when protection matters most.

[Live app](https://latch-finance.vercel.app) | [Live proof](https://latch-finance.vercel.app/proof) | [Demo video](https://youtu.be/rGw4lbKA14k)

## How it works

1. Latch deposits your SOL into **your own Phoenix trader account**.
2. In the same transaction it opens a **1x SOL short of the same size** on Phoenix's SOL perpetual market.
3. The short gains what the SOL loses and loses what it gains, so the dollar value holds.
4. While funding is positive the short is paid every hour. When it turns negative you pay it instead; the app always shows which.
5. **Unlatch** closes the short and returns your SOL in one transaction: all of it, or a quarter, half or three quarters.

```mermaid
flowchart LR
    W[Your wallet] -- "deposit SOL" --> A[Your Phoenix trader account]
    A -- "1x SOL short, same size" --> M[Phoenix SOL perp market]
    M -- "funding, hourly" --> A
    A -- "unlatch: close, withdraw SOL" --> W
```

**Non-custodial.** The server builds each transaction unsigned and your wallet signs it. The Phoenix account belongs to your wallet, and Latch cannot withdraw from it.

## Features

**Latch**
- One-tap latch in SOL or dollars, with a review of the dollars locked, the worst price, the fee, earnings per day and when it would be at risk.
- Price guard: the transaction is rebuilt at sign time and only signed if it still matches the quote on screen.
- Full or partial unlatch, with any leftover reserve settled in one approval.
- What-if chart and "if you had latched" replay on real Phoenix prices.

**Protect: prediction markets decide when**
- **Big moments:** upcoming Fed decisions and inflation reports with odds from Kalshi, Polymarket and World (read from its Solana program accounts).
- **SOL Fear Gauge:** Kalshi's daily strike ladder as one number, the chance SOL closes below a price today.
- **Event Shield:** latches before a moment and lets go after.
- **Odds Shield:** latches when the odds of a drop pass your line, lets go when they calm.
- **Price Shield:** latches if SOL falls to your line.
- **Earnings guard** and **Earn Autopilot:** let go when holding costs money, latch when it pays your rate.
- **Backtest:** what shielding would have done through past moments.

**Autopilot without custody**
- Uses Phoenix trader delegation: Latch's automation key can place orders in your Phoenix account and nothing else. Phoenix refuses it any withdrawal or re-delegation.
- Works with any wallet. One tap turns it off.

**Earn**
- Stake idle SOL into JitoSOL, hSOL, mSOL, JupSOL, INF or bSOL at live rates, and unstake back to SOL.
- Live comparison of what the same latch earns on Phoenix, Pacifica, Backpack and Jupiter Perps.

**On the record**
- Activity: every latch, unlatch, stake and autopilot move, read from mainnet.
- Live proof page with a link to every transaction.
- Profile: your funds, your Phoenix account and what autopilot has done.

## Safety and risks

- **Slippage limits.** Every order carries a price limit and fills in full or not at all.
- **Phoenix caps.** Latch reads Phoenix's live collateral limits and never deposits past them.
- **Regions.** Phoenix is not available in the US, Canada or the UK. Visitors there see a notice.
- **Liquidation.** The short is backed by your SOL. If SOL rises far enough, part of it can be lost. The app shows the price at which that happens.
- **Funding can cost you.** When it turns negative, the dollar value slowly shrinks.
- **Not audited.** Use small amounts.

## Run locally

Needs Node.js and pnpm 10.

```bash
git clone https://github.com/mitgajera/latch.git
cd latch
pnpm install
cp .env.example .env.local
pnpm dev
```

| Variable | Required | What it is |
| --- | --- | --- |
| `SOLANA_RPC_URL` | Yes | Solana mainnet RPC URL |
| `NEXT_PUBLIC_PRIVY_APP_ID` | For sign-in | Privy app id. Without it the app is read-only |
| `NEXT_PUBLIC_APP_URL` | No | Public URL, used in share links |
| `LATCH_BUILDER_FEE_BPS` | No | Latch fee on top of Phoenix's, default `0` |
| `LATCH_SLIPPAGE_BPS` | No | Price limit from the mark price, default `50` |
| `LATCH_RESERVE_BUFFER_BPS` | No | Extra reserve kept after an unlatch with a debt, default `2000` |
| `LATCH_CLIENT_IP_HEADER` | No | Client IP header for rate limits, default `x-real-ip` |
| `DATABASE_URL` | For shields | Postgres (Neon) for shield rules |
| `LATCH_KEEPER_KEY` | For autopilot | Automation key that places delegated orders |
| `QSTASH_URL`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` | For shields | Upstash QStash schedule that runs the shields |
| `PRIVY_SECRET`, `PRIVY_SIGNER_ID`, `PRIVY_SIGNER_KEY` | For autopilot on Privy wallets | Privy server signer, limited by a per-wallet policy |
| `LATCH_PROOF_WALLETS` | No | Wallets shown on the proof page |

Other commands: `pnpm test`, `pnpm build`, `pnpm lint`, `pnpm typecheck`.

## Tech stack

Next.js 16, React 19, Tailwind 4, TypeScript, Phoenix Rise SDK (`@ellipsis-labs/rise`), Solana Kit, Privy, Neon, Upstash QStash, Vitest.

## Project structure

```
src/
  app/          Landing, app pages (Home, Protect, Earn, Activity, Profile), proof, API routes
  components/   UI
  lib/latch/    Integer money math: quotes, fees, slippage, funding, safety
  lib/phoenix/  Phoenix reads and transactions: latch, unlatch, settlement, delegation, activity
  lib/staking/  Staking tokens and activity
  lib/events/   Fed and inflation calendar, prediction market odds
  server/       Services, config, rate limits, shields and keeper
```

## License

To be decided.
