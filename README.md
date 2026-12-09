# KDCM concept demonstrator

Kenya Digital Commodity Exchange Market (working name). A demonstration build that
follows one certified coffee lot, **KD-0412** (40 bags of AA from Nyeri
Highlands Coffee Cooperative), through every role from warehouse intake to
settlement.

**Illustrative data only.** All organizations, people and figures are
invented. Elements marked "Simulated" stand in for external systems
(warehouse receipt registry, certification bodies, settlement bank, identity
checks, regulator). This codebase is a demonstrator: the real product will not
inherit it.

- What was built and why: [`DECISIONS.md`](DECISIONS.md)
- The original brief: [`docs/PRD-v1.0.md`](docs/PRD-v1.0.md)

## Run it on a laptop (offline)

You need **Node.js 22** (20.18 also works). Use the internet once, to install:

```bash
git clone https://github.com/chuta/kdcm-demo.git
```

```bash
cd kdcm-demo
```

```bash
npm install
```

```bash
npm run demo
```

`npm run demo` builds the app and starts it. Then open
**http://localhost:3000**: the landing page. **Access KDCM** plays a short intro (click or press any key to skip), then opens the demo
itself, starting with the presenter's map of the journey (`/start`). From here on no network is needed: the app loads
nothing from the internet.

On later runs, if nothing has changed, `npm start` skips the build.

### If it fails with `ERR_REQUIRE_ESM`

This came from an older install. Pull the latest code, then reinstall from
scratch so npm picks up the fixed dependency:

```bash
git pull
```

```bash
rm -rf node_modules .next
```

```bash
npm install
```

Use Node 22 (the version in `.nvmrc` and `package.json`). Node 20.18 also
works locally; npm only prints a warning.

### Before every rehearsal and before the meeting

Click **Reset demo** (top right). It puts everything back to the starting
state in well under a second: the demo clock reads **Tue Dec 8, 2026 09:00
EAT**, KD-0412 is waiting at the warehouse, and Sale 49 is open.

### Membership onboarding

**Membership** (in the site menu, or `/membership`) shows the seven membership
types, from producer member to financing member, each with its scope,
requirements and illustrative fees. Each type has an online application:
organization, people, settlement account, documents, declarations, review.
**For the demo, prefill instead of typing.** One click fills every page,
declarations included, as that type's demo persona; then just press
**Continue** through to **Submit**. Prefill from:

- **Try with sample data** on each card of the membership overview;
- **Prefill as …** on each card of the application's first step;
- **Prefill form** at the top right of any later step.

A violet banner shows the form is prefilled, with **Clear** to start empty.
Every check still runs, so changing a field (for example net worth below the
minimum) still shows a refusal. Applications are **not stored**: they live in
the browser tab, and the checks on submit are simulated.

### The exchange and its rules

- **Market data** (`/market`) opens with the market board: a symbol for each
  grade and delivery centre (for example `ARA-AA-NBO`), last price, change,
  trend, today's price limits and open listings. The market status (OPEN,
  HALTED, CLOSED) and a price ticker sit under the menu on every screen and on
  the landing page.
- **Daily price limits**: a bid more than 10% away from the grade's last price
  before today is refused, with the band in the message. Try a bid of US$400
  on KD-0412.
- **Buyer default**: Tana Coffee Exporters bought a lot in Sale 48 and has not
  paid. On **Exchange admin → Sandbox**, **Advance one working day** passes its
  prompt date: Tana is declared in default and suspended, the stock goes back
  to the seller, and a notice appears.
- **Notices** (`/notices`) and **Members** (`/members`) are the public notices
  feed and the members register.
- **Regulations in practice** (`/regulations`) maps each Kenyan rule to the
  control that enforces it, with live counts from what has happened in the
  demo. Close the demo here.

### Adding a commodity (optional segment)

A new commodity needs configuration only, no code change. Run this after the
coffee story, or skip it; it is step 14 on the demo journey.

1. As the **Exchange administrator**, open **Exchange admin → Commodities and
   certification**. In **Add a commodity**, press **Prefill: Maize**, step
   through the six parts (commodity and unit, category and grades, quality
   ranges, certification, contract, review) and press **Create commodity and
   draft contract**.
2. Open **Contract specifications**. The maize contract `KDCM-MAI-MZW-SPOT`
   is a draft and not open for trading. **Submit to CMA**, then **Record CMA
   approval**.
3. **Market data** now shows `MZW-G1-NBO`, `MZW-G2-NBO` and `MZW-G3-NBO`.
4. Optional: as Achieng (Kiriti Farmers' Cooperative), record a maize delivery
   under **Record a delivery note**. As Samuel at the warehouse, an intake at
   14.5% moisture is refused against maize's 13.5% limit; 13% is accepted.

Reset demo removes the maize again.

### Funding and withdrawals (optional segment)

Bids are accepted only up to a buyer's available funds, fees included; funds
held for open bids and unsettled trades cannot be spent twice or withdrawn.

1. As **Daniel** (buyer), the **Fund your account** card shows the
   client-funds account and his reference, his member ID (`KDCM-TM-001`).
   **Simulate an incoming transfer**.
2. As **Esther** (settlement bank), **Incoming transfers** shows it; **Match
   and credit**. Daniel's balance and statement update.
3. On any lot, the bid form shows the available funds and how many bags they
   cover at today's reference price.
4. Back as Daniel, **Withdraw funds**: **Withdraw all** (the available balance
   less the US$15 fee) or **Partial withdrawal**, to one of his registered bank
   accounts. A one-time code from the simulated authenticator confirms it; a
   wrong code is refused, and three cancel the request. The receipt follows.

### Sealed reserves (optional segment)

Buyers never see a seller's reserve (DECISIONS D50). Bid limits come from the
grade's reference price, never the reserve.

1. As **Daniel** (buyer), the catalogue has no reserve column. On **KD-0413**
   the reserve reads "Sealed". Bid **285** for 20 bags: it is accepted.
2. As the **admin**, **Close and run the auction** for Sale 49.
3. Back as Daniel, KD-0413 shows **Not sold** and nothing else; so does
   **Market data**.
4. As **Peter** (Kiriti), the cooperative screen's **Sale results** show the
   best bid was US$5 below the reserve. On the lot page, **Change the reserve**
   for the next sale.

A contract can also switch on a **seller decision window** (Exchange admin,
Contracts), in which a seller may accept a best bid below its reserve after the
auction. It is off by default.

### Notifications (optional segment)

Every change to a member's money, stock, receipts, orders, membership or
obligations sends it a message (DECISIONS D51).

1. As **Daniel**, the bell in the header shows unread messages; open
   **Messages**. Below the list, **What you receive**: mandatory events are
   locked on; optional ones can be switched off per channel; the language can
   be Kiswahili.
2. Make a deposit and credit it as **Esther**: Daniel's message arrives with
   its email and SMS deliveries.
3. As the **admin**, **Exchange admin → Notifications** shows the event
   catalogue (channels, recipients, mandatory: configuration, not code) and the
   delivery log, with retries.

### Daily reconciliation (optional segment)

The reconciliation runs by itself at 17:00 on the demo clock (DECISIONS D52).

1. As **Daniel**, send a transfer and change the reference by one character.
   As **Esther**, the bank page shows it as "Unmatched reference", with no
   button to credit it.
2. As the **admin**, **Sandbox controls → Advance clock**. Switch to **Mercy A.
   (exchange finance)** and open **Reconciliation**: the report says the run
   was scheduled with no one logged in, transfers quoting a member ID were
   credited, and the breaks are queued. **Sign off the day** is refused.
3. As **Esther**, propose a fix for Daniel's transfer (credit a member, with a
   reason). As **Mercy**, approve it; the money moves only now. Mercy cannot
   approve a fix she proposed herself.
4. Resolve or explain the rest, then **Sign off the day**.

### Warehouse receipt financing (optional segment)

Members borrow from approved lenders against their warehouse receipts. KDCM
does not lend (DECISIONS D53).

1. As **David** (Tumaini Estate), open **Financing**. KD-0427 cannot be pledged
   (its inspection expired). Offer KD-0432 to **Kilele Agri Finance** with
   consent: above 60% of the collateral value is refused.
2. As **Otieno** (Ziwa Microfinance, another lender), the Lender page shows
   nothing of Kilele's; the receipt check says whether a receipt is pledged
   without naming anyone.
3. As **Wanjiru** (Kilele), approve with a loan agreement reference: the lien
   is recorded and KD-0432 cannot be listed.
4. As the **admin**, **Exchange admin → Financing**: publish a lower AA price
   (for example US$220) and **Revalue pledges now**. The pledge goes on value
   alert; David and Wanjiru are told by in-app, email and SMS.
5. As **Wanjiru**, consent to a sale of Ngare's pledged KD-0431 (paid first
   at settlement), or confirm David's cash repayment to release the lien.

### Switching roles

There is no login. Choose a demo user from the picker in the top bar; their
workspace opens.

| Role | Demo user |
|---|---|
| Producer / cooperative | Grace W., Nyeri Highlands Coffee Cooperative |
| Warehouse operator | Samuel O., Karibu Warehousing and Dry Mill |
| Certification officer | Joyce M., Kenya Coffee Quality Services |
| Buyer | Daniel K., East Africa Specialty Buyers Ltd |
| Buyer that defaults | Hassan A., Tana Coffee Exporters Ltd |
| Broker | Brian T., Rift Valley Commodity Brokers (bids for Mombasa Green Coffee Traders) |
| Settlement bank | Esther W., Highlands Settlement Bank |
| Exchange administrator | KDCM operations desk |
| Compliance officer | KDCM compliance |

Any page can be opened by anyone (a read-only view with a note). Every action
is checked on the server, so an action outside the user's role is refused, as
it would be in the real system.

## If the live demo fails

Play the backup recording:
[`e2e/recordings/kdcm-run-of-show.mp4`](e2e/recordings/kdcm-run-of-show.mp4)
(about 3 minutes, no sound). It is the whole run of show, recorded by the
browser test below.

## Checks

```bash
npm test
```

110 unit tests: every rule, including price limits, buyer default, adding a commodity, deposits and withdrawals, sealed reserves, notifications, reconciliation, receipt financing, state machine, the fee and matching engines, and
the hero lot with exact numbers (the cooperative is paid KES 1,723,241.34).

```bash
npm run typecheck
```

### Browser test of the whole run of show

The browser test needs Playwright with Chromium, which is not installed by
`npm install` (it is a large download):

```bash
npm install --no-save playwright && npx playwright install chromium
```

Start the app in one terminal with the simulated delay turned off:

```bash
KDCM_ADAPTER_DELAY_MS=0 npm start
```

Then, in another terminal:

```bash
npm run e2e
```

It resets the demo and plays every step through the real screens, then prints
`PASS: hero-lot run of show`. `npm run e2e:membership` checks the membership
application for all seven types, including the refusals (missing fields, net
worth below the minimum, ownership not adding up to 100%). `npm run e2e:funds` checks deposits, the bank's matching, funds on the bid form and both kinds of withdrawal. `npm run e2e:reserve` checks that buyers never see a reserve, that a bid below it is accepted, and that the lot closes as "Not sold" with the gap shown to the seller only. `npm run e2e:notify` checks the bell and inbox, a deposit's in-app, email and SMS messages in Swahili, locked mandatory events, one-time codes kept out of the inbox, and the exchange editing the event catalogue. `npm run e2e:finance` checks the pledge request with consent, the loan-to-value limit, the lender's restricted view and receipt check, the lien blocking a listing, the value alert and the lender's sale consent and repayment. `npm run e2e:reconcile` checks the scheduled run, automatic crediting, the two-person fix, the refused self-approval and the sign-off. `npm run e2e:commodity` adds maize through the admin screens, approves its
contract, checks the board, and delivers and receives a maize lot. To remake the backup recording, start the app
with the normal delay (`npm start`), then run `npm run e2e:record`. The video
is written to `e2e/recordings/`.

The product images on the landing page (`public/landing/`) are screenshots of
the app. To remake them after a screen changes, run `npm run e2e` (so KD-0412
is traded and settled), then `node e2e/landing-shots.mjs`.

## Deploying to Vercel

Import the GitHub repository in Vercel and deploy with the default settings
(framework: Next.js). `package.json` pins Node 22, which the database library
needs: newer Node versions cannot build it.

On Vercel the demo keeps its database in the server's temporary folder, so
treat a Vercel link as a **preview to share, not the venue for the live
demo**:

- The demo resets itself whenever Vercel starts a fresh server, for example
  after a quiet spell.
- If Vercel runs more than one server at once, each has its own copy of the
  demo, so a change can seem to disappear on the next page.
- Anyone with the link can act as any demo user and press Reset.

For the meeting, run it on the laptop as described above.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `KDCM_ADAPTER_DELAY_MS` | `600` | How long each simulated external system takes to answer |
| `KDCM_DATA_DIR` | `data/` (on Vercel: the temp folder) | Where the SQLite database file is kept |

Certification schemes, contract specifications and sandbox caps can be changed
in the app, under the **Exchange admin** tabs. Fees, the levy rate and Kenyan
public holidays are configuration in `seed/base.ts`: edit it, run
`npm run seed`, then reset the demo.

## Where things are

| Folder | What it holds |
|---|---|
| `src/domain` | The business rules: state machines, matching, fees, pre-trade checks, settlement. No I/O |
| `src/adapters` | Interfaces for the external systems, and the simulated versions |
| `src/server` | SQLite storage (the audit log is append-only), sessions, the command endpoint |
| `src/app`, `src/ui` | The screens |
| `seed` | Starting data. `npm run seed` rebuilds `seed/seed.json` by replaying four weekly sales through the real rules |
| `tests`, `e2e` | Unit tests and the browser run of show |

Concept demonstrator by UTribe.
