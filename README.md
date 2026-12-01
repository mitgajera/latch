# Latch

**Lock the dollar value of your SOL. Keep the SOL.**

Latch is for people who hold SOL and want to stop riding its price for a while without selling it. You pick an amount, press Latch, and that SOL keeps the same dollar value until you unlatch, whether SOL goes up or down. Your SOL stays in your own Phoenix account the whole time, and you can unlatch whenever you like.

**Live:** [latch-two-tau.vercel.app](https://latch-two-tau.vercel.app)

| Page | What it is |
| --- | --- |
| `/` | Landing page: a live flatline demo, how it works, safety, today's rates from Phoenix, FAQ |
| `/app` | The app: latch, latched view, simulator, replay, event shield |
| `/app/activity` | Your latch history, read from your Phoenix trader account |
| `/app/profile` | Wallet, sign-in methods, your Phoenix account, history summary, preferences, help |
| `/learn` | A plain-words guide: what a latch is, costs, earning, risks and safety, with live figures |

## How it works

1. Latch deposits your SOL as collateral into **your own Phoenix perps trader account**.
2. In the same transaction it opens a **1x SOL short of the same size** on Phoenix's SOL perpetual market.
3. While latched, the short gains what the SOL loses and loses what the SOL gains, so the dollar value holds.
4. **Funding:** while funding is positive, the short is paid funding every hour, so you earn while latched. When funding turns negative, you pay it instead. The latched screen shows which one is happening and how much per day. Latch shows today's rate as "about X% a year, changes hourly, can be negative" and never calls it a guaranteed yield or APY. Phoenix does not accept liquid staking tokens as collateral, so latched SOL does not earn staking rewards.
5. **Unlatch** closes the short and withdraws your SOL back to your wallet in one transaction. If closing leaves a small dollar debt (fees, or funding paid), Phoenix keeps a small SOL reserve until that debt is settled. Latch then offers "Finish and bring it back": one transaction that swaps just enough of the reserve to clear the debt and returns the rest of the SOL to your wallet.

```mermaid
flowchart LR
    W[Your wallet] -- "1. deposit SOL" --> A[Your Phoenix trader account]
    A -- "2. open 1x SOL short, same size" --> M[Phoenix SOL perp market]
    M -- "funding, hourly (+ or -)" --> A
    A -- "3. unlatch: close short, withdraw SOL" --> W
```

**Non-custodial.** The Latch server builds each transaction unsigned; your wallet signs and sends it. The one exception is first-time setup, which your wallet signs and the Latch server relays to Phoenix for its co-signature. The Phoenix account belongs to your wallet. Latch holds no keys and cannot move your funds.

## Features

Everything below exists in `main` today.

| Feature | What it does | Where |
| --- | --- | --- |
| Sign in | Privy login with email, or a Solana wallet: Phantom, Solflare, Backpack, or any detected Solana wallet | `src/components/wallet.tsx` |
| First-time Phoenix setup | One transaction that creates your Phoenix trader account, with your own wallet as fee payer. Latch accepts only Phoenix setup instructions for your own trader account, plus a capped wallet priority fee, before relaying it | `src/lib/phoenix/onboarding.ts`, `src/app/api/onboard/*` |
| Latch in SOL or USD | Enter the amount in SOL or in dollars, see a live quote (SOL deposited, dollar value locked, fee, liquidation price, safety, funding per day) | `src/components/latch-card.tsx`, `src/lib/latch/quote.ts` |
| Price guard | The transaction is rebuilt at sign time and only signed if it deposits the same SOL, locks at least as much, and its worst price is no worse than the quote on screen. Otherwise you are asked to check the new amount | `quoteStillHolds` in `src/lib/client/api.ts` |
| Latched view | Dollar value held, what the SOL would be worth unlatched, funding earned or paid per day and any funding waiting to settle, a safety meter with the liquidation price, and Unlatch | `src/components/latched-view.tsx` |
| Review and done steps | Before the wallet prompt, the Latch review shows the dollar value you lock at least, the worst price, the fee, earning (or cost) per day and when it would be at risk. The Unlatch review shows the SOL back now, any SOL coming back shortly after, its dollar value against the latched value, and the fee. Each ends in a done step with a Solscan link that stays on screen until you move on | `src/components/flow-steps.tsx`, `latch-card.tsx`, `latched-view.tsx` |
| Returning the reserve | After an unlatch, any SOL left in the Phoenix account is shown with a button to bring it back to your wallet | `LeftoverNotice` in `src/components/latch-app.tsx` |
| Settlement in one approval | When an unlatch leaves a small dollar debt, one transaction swaps just enough SOL to clear it through Phoenix and returns the rest. Phoenix's swap instructions are validated, may not touch the user's other token accounts, and the whole transaction is simulated before you sign | `src/lib/phoenix/settlement.ts` |
| Event shield and market odds | The next US rate decisions and inflation reports with countdowns, Kalshi traders' odds as plain information (never advice), and "latch before, unlatch after" with a local reminder. Automatic unlatch is not built yet | `src/components/event-shield.tsx`, `src/lib/events/` |
| "If you had latched" replay | Pick a past date and amount, and see what latching then would have kept, using Phoenix SOL price candles over 7, 30 or 90 days | `src/components/replay.tsx`, `src/lib/latch/replay.ts` |
| What-if simulator | Drag a future SOL price and compare your SOL latched vs not latched | `src/components/simulator.tsx` |
| Share card and X preview | A 1200x630 card image of your latch, a share page whose X / Open Graph preview is that card, Share on X and copy link | `src/app/api/share/latch`, `src/app/share`, `src/lib/share.ts` |
| Solana Blink | A Solana Action with "Latch 1 SOL", "Latch 5 SOL" and a custom amount; `actions.json` maps `/` and `/app` to it so the site URL unfurls as a Blink | `src/app/api/actions/latch`, `src/app/actions.json` |
| Activity page | A day-by-day timeline of your setup, latch, unlatch and returned-reserve transactions, read from your Phoenix trader account, with Solscan links | `src/app/app/activity`, `src/lib/phoenix/activity.ts` |
| Landing page | A live demo chart where the latched line holds flat while the market moves, how it works, what keeps it safe, today's live rate and fee from Phoenix, FAQ, and a link preview image | `src/app/page.tsx`, `src/components/landing/` |
| Learn page | A plain-words guide with a table of contents, diagrams, live costs and earning figures from Phoenix (marked out of date after two minutes), risks and safety | `src/app/learn`, `src/components/learn/` |
| Profile and settings | Wallet and sign-in methods, wallet export for email sign-ins, your Phoenix account address with Solscan links, a summary of your latch history, SOL or USD preference, welcome cards toggle, help links | `src/app/app/profile`, `src/components/profile/` |
| First-run welcome | Three cards for signed-in visitors with no latch yet: what a latch does, what it costs, what you give up. Dismissal is remembered on the device | `src/components/welcome.tsx` |
| Live price chip | SOL price from Phoenix with its 24 hour move, rolling only the digits that change, and a live dot that stills when Phoenix stops answering | `src/components/price-chip.tsx`, `src/lib/client/change.ts` |
| Calm motion and states | Charts morph to new values, figures roll or count, and every chart has one loading, empty and error look. Reduced motion is respected | `src/lib/client/motion.ts`, `src/components/figure.tsx`, `src/components/state-panel.tsx` |
| Region notice | A banner for visitors from the US, Canada and the UK, where Phoenix is not available | `src/components/region-notice.tsx`, `src/server/region.ts` |
| Phone layout | Phone-width screens and a bottom tab bar for Overview, Activity, Learn and Profile | `src/components/bottom-nav.tsx` |


## What is real and what is not

- **Phoenix is mainnet only.** There is no devnet market, so every Latch transaction is a real mainnet transaction against the real Phoenix programs.
- **Verified locally** by the owner, by running the real Phoenix programs in LiteSVM (that harness is not part of this repository):
  - latch (deposit SOL and open the short)
  - unlatch (close the short and withdraw SOL)
  - a price spike against a latched position
  - the liquidation price math against the program
  - user-paid first-time setup followed by a latch
- **Not yet verified on mainnet:**
  - that Phoenix's API accepts the user's wallet as the setup fee payer
  - the settlement swap that clears a post-unlatch debt: whether Phoenix's swap route needs a sign-in, and whether its real instructions pass Latch's checks and Phoenix's on-chain checks in one transaction
  - the Blink with real wallets and Blink clients
  - the Activity page on a real latch
- **Not audited.** No security audit has been done. Use small amounts.

## Built before vs during the hackathon

This is a submission to the Solana Foundation "Perps and Prediction Markets" hackathon, which opened on 1 Dec 2026. Most of Latch was built before that, between 19 and 30 Nov 2026. Dates come from `git log --format="%ad %s" --date=short main`.

### Before the hackathon (19 to 30 Nov 2026)

| Date | Area | What was built |
| --- | --- | --- |
| 19 Nov | Project setup | Next.js, Tailwind and TypeScript scaffold; Phoenix SDK, Solana Kit and Vitest |
| 19 Nov | Math engine | Integer money helpers, latch quote with slippage floor, liquidation price and safety level, unlatch settlement quote, funding rate conversion, SOL withdrawal plan around unlatch debt |
| 19 Nov | Phoenix adapter | Latch and close transactions, unlatch with SOL withdrawal and settlement swap request, trader onboarding, live SOL market parameters, live short and dollar balance, positions read through Phoenix's Hawkeye view |
| 19 Nov | Server and API | Latch service with env config, market, latch, unlatch, account, price history and region routes |
| 19 Nov | App UI | Design tokens and logo, latch home, simulator and latched screens, phone layout |
| 19 Nov | Sign-in and sending | Privy sign-in, shared sign-and-send flow, latch and unlatch from the app, returning the reserve |
| 20 Nov | Onboarding | User-paid Phoenix setup: plan with the user as fee payer, verify the signed transaction, relay it, rate limits, setup offer in the latch card |
| 20 Nov | Latch in dollars | Typed dollar amounts converted to SOL |
| 20 Nov | Replay | 7, 30 and 90 day price history and the "If you had latched" replay |
| 20 Nov | Share and Blink | Share card image, share page with X preview, Solana Blink |
| 20 Nov | Activity | Activity classification from trader account transactions, activity route and page, top bar and phone tab bar links |
| 20 Nov | README | This document |
| 20 Nov | Event shield | US rate decision and inflation calendar, Kalshi odds route with caching and graceful failure, Event shield section with reminders |
| 20 Nov | Settlement | Validated Phoenix swap paired with the SOL withdraw in one transaction, simulation checks on the user's token accounts, wallet rent check |
| 20 Nov | Latch and unlatch flows | Review and done steps for both, focus handling, done steps held against the background refresh |
| 25 Nov | Deployment | Vercel deployment with server functions in Frankfurt, outside Phoenix's restricted regions; README for the event shield, settlement and review steps |
| 30 Nov | Pages | App moved to `/app`; landing page, Learn page, Profile and settings page, link preview image |
| 30 Nov | Design | Chart morphing, rolling and counting figures, shared loading, empty and error states, first-run welcome, colour and shadow tokens |

### During the hackathon (from 1 Dec 2026)

| Date | Area | What was built |
| --- | --- | --- |
| 1 Dec | Price chip | Live SOL price chip with the day's move, the Solana logomark, and honest live or stale status |
| 1 Dec | Reliability and accessibility | Fixes across the landing, Learn and Profile pages from review: fresher odds, stale live figures marked, focus handling, screen reader wording |
| 1 Dec | App polish | Welcome cards on `/app`, a Profile control to show them again, shared loading panels, top bar tidy |

## Tech stack

| Part | Package | Version |
| --- | --- | --- |
| Framework | `next` | 16.4.6 |
| UI | `react`, `react-dom` | 19.3.0 |
| Styling | `tailwindcss`, `@tailwindcss/turbopack` | 4.3.3 |
| Language | `typescript` | 5.9.3 |
| Phoenix SDK | `@ellipsis-labs/rise` | 0.8.2 |
| Solana | `@solana/kit` | 8.6.0 |
| Solana program clients (Privy peer dependencies) | `@solana-program/system`, `@solana-program/memo` | 0.16.0 |
| | `@solana-program/token` | 0.18.0 |
| Sign-in | `@privy-io/react-auth` | 3.51.3 |
| Tests | `vitest` | 5.1.1 |
| Lint | `eslint`, `eslint-config-next` | 9.39.5, 16.4.6 |
| Compiler | `babel-plugin-react-compiler` | 1.0.0 |
| Package manager | `pnpm` | 10.22.0 |

## Run locally

You need Node.js and pnpm 10.

```bash
git clone https://github.com/mitgajera/latch.git
```

```bash
cd latch
```

```bash
pnpm install
```

Copy `.env.example` to `.env.local` and fill it in:

| Variable | What it is |
| --- | --- |
| `SOLANA_RPC_URL` | Solana mainnet RPC URL. Required. The public endpoint works for trying it out; use a private RPC for real use. |
| `LATCH_BUILDER_FEE_BPS` | Latch's own fee on top of Phoenix's taker fee, in basis points. Default `0`. |
| `LATCH_SLIPPAGE_BPS` | Worst price the latch or unlatch order may fill at, in basis points from the mark price. Default `50` (0.5%). |
| `LATCH_RESERVE_BUFFER_BPS` | Extra SOL kept back after an unlatch with a dollar debt, on top of the minimum Phoenix requires, in basis points. Default `2000` (20%). |
| `NEXT_PUBLIC_PRIVY_APP_ID` | Your public Privy app id from dashboard.privy.io. Without it the app runs read-only. |
| `LATCH_CLIENT_IP_HEADER` | The request header your host sets with the client IP, used for rate limits. `x-real-ip` on Vercel and most proxies, `cf-connecting-ip` behind Cloudflare. Default `x-real-ip`. |
| `NEXT_PUBLIC_APP_URL` | Public URL of the app, used in share links and Blink icons. Falls back to the request origin. |

Then:

```bash
pnpm dev
```

```bash
pnpm test
```

```bash
pnpm build
```

`pnpm lint` and `pnpm typecheck` are also available. `pnpm measure:tx` prints the size of the latch and unlatch transactions.

## Project structure

```
src/
  lib/latch/      Math engine: exact integer math for quotes, fees, slippage, funding,
                  liquidation price, safety level, unlatch and withdrawal plans, replay
  lib/phoenix/    Phoenix adapter: live market and account reads, latch, unlatch and
                  reserve transactions, onboarding, settlement, activity
  lib/events/     US rate decision and inflation calendar, Kalshi market data parsing
  lib/client/     Browser API client, number formatting, motion, preferences, 24h change
  lib/share*.ts   Share links, card text and share page metadata
  server/         Latch service, env config, rate limits, region check, Blink helpers,
                  share card font and mark
  app/page.tsx    Landing page
  app/app/        The app, plus its activity/ and profile/ pages
  app/learn/      Learn page
  app/api/        API routes (below)
  app/share/      Share page with the card as its preview image
  components/     Latch card, latched view, simulator, replay, wallet, navigation,
                  price chip, welcome, state panels
    landing/      Landing page sections
    learn/        Learn page sections and diagrams
    profile/      Profile and settings sections
scripts/          Transaction size measurement
```

API routes:

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/market` | GET | Live SOL price, funding rate, fees, minimum size, exchange headroom |
| `/api/history` | GET | SOL price history for 7, 30 or 90 days |
| `/api/region` | GET | Visitor country and whether Phoenix is restricted there |
| `/api/account` | POST | A wallet's latch status, earnings, safety and unlatch plan |
| `/api/latch/preview` | POST | Quote for a latch amount |
| `/api/latch/transaction` | POST | Unsigned latch transaction |
| `/api/unlatch/transaction` | POST | Unsigned unlatch, settlement or return-reserve transaction |
| `/api/odds` | GET | Kalshi odds for SOL and upcoming US events, or `available: false` |
| `/api/onboard/transaction` | POST | Unsigned first-time Phoenix setup transaction |
| `/api/onboard/submit` | POST | Verify and relay the signed setup transaction |
| `/api/activity` | POST | A wallet's latch history from its Phoenix trader account |
| `/api/share/latch` | GET | Share card image |
| `/api/actions/latch` | GET, OPTIONS, POST | Solana Action (Blink) for latching |
| `/api/actions/latch/icon` | GET | Blink icon |
| `/actions.json` | GET, OPTIONS | Maps the site to the Blink |

## Safety and limits

- **Price guard.** The latch is rebuilt at sign time and only signed if it still matches the quote you saw (see Features).
- **Slippage.** Every order carries a price limit: the short may not fill below the mark price minus `LATCH_SLIPPAGE_BPS`, and the unlatch may not fill above the mark price plus it. Orders must fill in full or not at all.
- **Phoenix caps.** Phoenix limits SOL collateral per trader and across the exchange; today that is 1,000 SOL per user and 50,000 SOL exchange-wide. Latch reads the live limits from Phoenix and deposits no more than the room left.
- **Wallet buffer.** Latch keeps about 0.0004 SOL in your wallet for network fees and rent.
- **Region.** Phoenix's terms exclude the US, Canada and the UK. Visitors from those countries see a notice in the app, and the Blink refuses them. The country comes from the host's geo header (Vercel or Cloudflare); other hosts report no country.
- **Rate limits** per IP on setup, Blink, share card and activity requests, and per wallet on setup submission and Blink transactions.

Risks in plain words:

- **Liquidation.** The short is backed by your SOL. If SOL rises far enough, the position can be liquidated and you lose part of the SOL. The latched screen shows the liquidation price and a safety level.
- **Funding can cost you.** When funding turns negative, you pay it, and your dollar value slowly shrinks.
- **Fees.** Phoenix charges a taker fee to open and to close, so a latch costs a little.
- **Leftover reserve.** If unlatching leaves a dollar debt, part of your SOL stays in your Phoenix account until the debt is settled.
- **Smart contract and platform risk.** Your funds sit in Phoenix. Latch is unaudited, and its code could have bugs.

## License

License to be decided.
