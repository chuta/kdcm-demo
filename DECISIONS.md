# KDCM concept demonstrator: spec review and decisions

Companion to `docs/PRD-v1.0.md`. The PRD stays the source of truth. This file
fixes the gaps, contradictions and open choices it left, as the PRD itself
asks ("record the choice in DECISIONS.md"). Where this file and the PRD
disagree, this file wins for the build.

Status: **agreed** · Dec 6, 2026. Chimezie (program lead) delegated the open sign-offs to the build team's judgement; they are recorded in section I.

Each decision has an ID (D1, D2 …) so code, tests and review comments can
point to it. ⚠ marks the decisions that change something the PRD states
explicitly.

---

## A. Blocking contradictions in the PRD

### D1 ⚠ Nyeri cannot be both "awaiting approval" and "already listed"
The run of show approves Nyeri Highlands at 0:30, but seed lot KD-0413
belongs to Nyeri and starts as *Listed*. A pending participant can't have a
published listing (business rule 1).

**Decision:** KD-0413's depositor becomes **Kiriti Farmers' Cooperative**.
Nyeri starts as `pending`, so the hero cooperative's onboarding stays in the
story. All other cooperatives are seeded `approved`.

### D2 ⚠ Two competing bids need call-auction mode, so it becomes a Must
In continuous matching (Must), the first bid at or above US$320 fills the
whole lot at once, and the second buyer never competes. Run-of-show step 8
only works with call auction (Should).

**Decision:** promote **call auction to Must**. The Arabica contract runs in
call-auction mode, as the Nairobi Coffee Exchange does. Continuous matching is
still built and unit-tested, and the Robusta contract uses it (D6).

### D3 Orders target a lot, not a pooled contract book
The data model lets an order reference either a listing or a contract
version. The two lead to different engines.

**Decision:** every order references one **listing**, which means one lot and
one receipt. The order book is per listing, and the contract version comes
from the listing. This keeps every trade traceable to its cooperative, which
is the appendix's lesson from Ethiopia's exchange.

### D4 ⚠ What "release" and "receipt transfer" mean at settlement
The PRD says the warehouse "releases" stock **and** the receipt "transfers to
the buyer". Read literally, the buyer ends up holding a receipt for coffee
that has left the warehouse.

**Decision:** delivery means **transfer of title inside the warehouse**.
- The warehouse operator's *Confirm release* earmarks the bags out of the
  seller's account and into the buyer's.
- At settlement the receipt's holder becomes the buyer (`transferred`), and
  the seller's inventory record goes to `released` ("released to buyer").
- Loading coffee out of the warehouse physically is out of scope.

### D5 Inventory states: one list
M4 and the state-machine table list different states.

**Decision:** use the state machine's list: `received`, `in_certification`,
`available`, `reserved`, `traded`, `released`, `rejected`, plus `pledged`
(Could, not built unless time allows). **Listing eligibility is computed,
not stored:** the lot is `available` *and* every certification its contract
requires is approved and unexpired. An expired certification is a
certification state, not an inventory state, so KD-0427 starts `available`
but ineligible.

### D6 Robusta has no grades and no contract
KD-0430 is Robusta, but only Arabica grades are defined.

**Decision:** Robusta grades are **Screen 18, Screen 15, Screen 12, FAQ**.
This is an illustrative convention, labeled as such, and Kefa's grades drop
in as data. KD-0430 is Screen 15. A second contract, **KDCM-COF-ROB-SPOT**,
runs in **continuous** mode. KD-0430 never reaches trading in the demo, so
continuous mode is covered by unit tests and by the e2e test.

### D7 Participant `rejected` state
`rejected` appears in the transitions but not in the states.

**Decision:** the states are `pending`, `approved`, `rejected`, `suspended`.
`rejected` is terminal; to try again, the organization registers again.

---

## B. Market design choices the PRD left open

### D8 Contracts: one per category, grades as a permitted list
The seeded contracts are:

| Field | KDCM-COF-ARA-SPOT | KDCM-COF-ROB-SPOT |
|---|---|---|
| Category | Arabica | Robusta |
| Permitted grades | AA, AB, PB, C, E, TT | Screen 18, 15, 12, FAQ |
| Required certification | KDCM quality inspection | KDCM quality inspection |
| Optional schemes | Rainforest Alliance, Fairtrade, Organic | none |
| Matching mode | Call auction | Continuous |
| Lot unit | 50 kg bag | 50 kg bag |
| Min / max per listing | 10 / 500 bags | 10 / 500 bags |
| Price | US$ per 50 kg bag, step **US$1** | same |
| Delivery center | Karibu Warehousing and Dry Mill, Nairobi | same |
| Delivery terms | In-store, title transfer (D4) | same |
| Settlement | DvP, T+5 working days | same |
| Status at reset | v1 approved | v1 approved |

### D9 Trading sessions belong to a contract, not a contract version
A session ("Sale 49") opens for a contract ID and covers listings on any
approved version of it. That lets v1 and v2 listings sit in the same sale
(D16). The Arabica Sale 49 is **already open at reset**, which saves a click
in the demo.

### D10 Call-auction rules
- While the session is open, buyers submit limit bids on a listing. Bids are
  visible in the book; bidder names are hidden from other buyers.
- When the admin closes the session, each listing clears on its own.
  - Bids are ranked by price, then by time.
  - Bids fill from the top until the listing's quantity runs out.
  - Bids below the reserve never fill.
- **Uniform price:** every fill on a listing trades at the lowest accepted
  bid's price.
- Partial fills are allowed. Unfilled bids expire when the session closes,
  and their funds holds are released.
- The listing is the seller's offer, so sellers place no separate orders in
  call mode.

### D11 Continuous rules
- Publishing a listing places a resting sell order at the reserve.
- A bid at or above the best ask fills at the resting price, with price-time
  priority. Partial fills are allowed.

### D12 ⚠ Who pays which fees
The PRD gives fee rates but not who pays them. All rates live in
configuration.

| Fee | Rate | Paid by |
|---|---|---|
| Exchange fee | 0.3% | Buyer **and** seller |
| Investor compensation levy | **0.01% placeholder, shown as "rate to confirm"** | Buyer **and** seller |
| Settlement provider fee | 0.3% | Buyer |
| Broker fee | 1% | The client, only on brokered orders |

The buyer's funds check is `price × qty + buyer fees`. That amount is
**held** when the bid is accepted and released if the bid doesn't fill. The
cooperative's payout is `value − seller fees`, converted at KES 129 per US$.

### D13 Partial fills split the receipt
At settlement, if the traded quantity is less than the receipt's quantity:
- the registry adapter issues a new receipt to the buyer for the traded
  bags;
- the seller's receipt is reduced to the remainder and goes back to `issued`.

### D14 Settlement mechanics
- **Payment confirmation** is the settlement bank's *Confirm payment*. It
  turns the buyer's hold into a debit, through the bank adapter.
- **Delivery confirmation** is the warehouse operator's *Confirm release*
  (D4).
- The first confirmation moves the trade to `processing`; both together move
  it to `settled`. At `settled`, the receipt transfers and the payout is
  credited.
- If T+5 passes, the trade goes to `failed`:
  - the hold is released;
  - the seller's inventory goes back to `available`;
  - the receipt goes back to `issued`;
  - an alert is raised.
- Either party can raise `disputed`. Compliance then moves the trade back to
  `processing` or to `failed`, with a recorded outcome.

### D15 Certification expiry while a lot is listed
When a required certification expires or is rejected:
- any published listing on the lot is **withdrawn**;
- its open bids are cancelled and their holds released;
- the inventory goes back to `available`, now ineligible.

The refusal message names the date, for example "Certification expired on
Nov 30, 2026".

### D16 Contract versioning in the demo
Editing an approved contract creates a v2 draft. The draft is submitted, then
approved through a simulated CMA step with about 1 s of delay. When v2 is
approved, v1 becomes `superseded`.

Listings already published on v1 **keep v1** and still trade. New listings
must use the current version (rule 4, checked when the listing is created).
The demo edit is to add a second delivery center, *Mombasa*.

### D17 Listing flow
1. The cooperative creates a listing; it goes `draft` → `pending_approval`.
2. The admin publishes it. Publishing reserves the inventory and encumbers
   the receipt.
3. The rules are checked both at submission and at publication:
   - the quantity can't exceed what is available;
   - a receipt can back only one open listing (rule 5);
   - the lot must be eligible.

### D18 Order of pre-trade checks and refusal messages
The server runs the checks in this order and returns the **first** failure,
in plain words:

1. Participants approved; for broker orders, the broker is authorized for the client and the client has acknowledged the risk disclosure
2. Session open (and no halt)
3. Price is a multiple of the step
4. Quantity is between 1 and the remaining quantity on the listing
5. Within the participant's trading limit
6. Within the sandbox per-transaction cap
7. Funds cover price × qty plus buyer fees
8. No self-trade (if it fails, raise an alert)

The broker check moved to step 1 during the build: an unauthorized broker
should be stopped before anything else is evaluated.

### D19 Demo clock
The app runs on a **demo clock, not the laptop's clock**, so the demo is the
same every time.
- Reset sets it to **Tue Dec 8, 2026 09:00 EAT**.
- The admin's sandbox panel has *Advance 1 working day*, to demonstrate a T+5
  failure or a certification expiry.
- Kenyan public holidays are configuration: Dec 12 (Jamhuri Day), Dec 25,
  Dec 26 and Jan 1. A hero trade on Dec 8 must settle by **Tue Dec 15**.

### D20 Limits
Compliance sets two kinds of limit per participant:
- **maximum order value** (US$);
- **position limit** (bags held per commodity, counting holds).

The sandbox per-transaction cap (US$25,000) is a separate, market-wide
check.

### D21 Self-trade
The seed includes one past self-trade alert: a broker bid for Kiriti on
Kiriti's own listing KD-0418, refused. The same attempt can be repeated live
from the broker screen, and it raises a new alert.

---

## C. Seed data corrections and additions

### D22 Lot starting states, made exact
- **KD-0412** has a delivery note from Nyeri but no inventory record. Warehouse
  intake creates the record in the `received` state. Nyeri must be approved
  first.
- **KD-0413** is Kiriti's (D1). Inventory `reserved`, receipt `encumbered`,
  listing published on contract **v1**, in Sale 49.
- **KD-0418:** the "Certifications: None" column means *no optional
  schemes*. The required KDCM inspection is seeded as approved. Inventory
  `reserved`, listing published on v1, in Sale 49.
- **KD-0421** settled last week. Buyer: Mombasa Green Coffee Traders, which
  now holds the receipt.
- **KD-0427:** KDCM inspection issued Sep 1, expired **Nov 30, 2026**.
  Inventory `available`, not eligible to list.
- **KD-0430:** inventory `in_certification`, KDCM inspection `pending`.

### D23 Extra seed participants
- **Sunrise Agro Traders**, `pending`, with an identity check that returns
  *refer*, so the admin has someone to **reject** with a reason.
- **Mombasa Green Coffee Traders** is a client of **Rift Valley Commodity
  Brokers**, with the risk disclosure not yet acknowledged. This gives the
  broker role a live part in step 8.
- The demo user picker shows the 9 role personas plus Mombasa Green. The
  other cooperatives sit under "More participants".

### D24 Certification validity for the hero lot
- KDCM quality inspection: issued Dec 8, valid 90 days, to Mar 8, 2027.
- Rainforest Alliance: certificate RA-KE-0457-26 (fictional), expiring Jun 30,
  2027.

### D25 Trade history
There are 20 settled trades from Nov 9 to Dec 4, so the charts aren't empty.
Price bands in US$ per bag (illustrative):

| Grade | Band |
|---|---|
| AA | 300–360 |
| AB | 270–310 |
| PB | 290–320 |
| C | 240–260 |

Every figure in the demo is computed from these trades plus the live ones.
None is hard-coded.

### D26 New entities beyond the PRD data model

| Entity | What it holds |
|---|---|
| `DeliveryNote` | A lot delivered but not yet received |
| `Account` | Participant, currency, balance, held amount (segregated per client) |
| `FundsHold` | A hold placed by a bid |
| `BrokerClient` | Which clients a broker may trade for, and whether each acknowledged the risk disclosure |
| `FeeSchedule` | Fee rates and who pays each |
| `Holiday` | Kenyan public holidays used for T+5 |
| `DemoClock` | The demo clock's current time (kept in `SandboxConfig`) |

---

## D. The hero lot, with numbers

These figures are the expected values in the end-to-end test.

| Step | Value |
|---|---|
| Intake | 40 bags AA, 2,004 kg net, moisture 10.8%, bay B-07 |
| KDCM inspection | Screen 18+, defects 4 per 300 g, cup score 87, liquorer "J. Mwangi" (fictional) |
| Receipt | WR-KE-2026-000412, simulated registry |
| Listing | On contract **v2** (after step 6), reserve US$320, 40 bags, Sale 49 |
| Refused bid | Mombasa via broker at US$330.50: "Price must be a multiple of US$1." |
| Bids | Mombasa via broker 40 @ US$330 (hold US$13,412.52, including the 1% broker fee); East Africa Specialty 40 @ US$335 (hold US$13,481.74) |
| Close Sale 49 | East Africa Specialty wins 40 bags @ **US$335**; trade value **US$13,400**; Mombasa's hold released |
| Buyer pays | 13,400 + 40.20 exchange + 40.20 settlement + 1.34 levy = **US$13,481.74**; balance 60,000 → 46,518.26 |
| Seller fees | 40.20 exchange + 1.34 levy |
| Payout | **US$13,358.46 = KES 1,723,241.34** at 129 |
| Settlement deadline | Tue Dec 15, 2026 (T+5 working days) |
| End state | Trade `settled`; receipt `transferred` to East Africa Specialty; inventory `released`; the trade appears in public prices for AA |

Compliance step (10), after the admin opens Sale 50:
1. Set East Africa Specialty's maximum order value to US$10,000.
2. East Africa Specialty bids 64 @ US$295 on KD-0413 (US$18,880). The order is
   refused: "Order value US$18,880 exceeds your limit of US$10,000".
3. Halt trading: every new order is refused. Resume.

---

## E. Revised run of show

The changes from the PRD are in **bold**.

1. **0:00** Why KDCM.
2. **0:30 Admin.** Approve Nyeri; **reject Sunrise Agro with a reason**. Show
   the coffee configuration.
3. **1:30 Warehouse.** Receive KD-0412. Send it for certification.
4. **2:30 Certification.** KDCM inspection and Rainforest Alliance; approve.
   Add a new scheme live.
5. **4:00 Warehouse.** Issue the receipt (simulated registry).
6. **4:30 Admin.** Show contract v1. **Edit it, so v2 is created, submitted and
   approved (simulated CMA). KD-0413 still shows v1.**
7. **5:00 Cooperative.** List KD-0412 at US$320. **Admin publishes it in one
   click.**
8. **5:30 Buyers.**
   - **The broker places Mombasa's bid; the risk disclosure is acknowledged
     first.**
   - Show the refused bid.
   - Both buyers bid.
   - **Admin closes Sale 49 and the auction clears at US$335.**
9. **7:00 Settlement.** Bank confirms payment, **so the trade is
   `processing`, not settled**. Warehouse confirms release, so it is
   `settled`. Show the cooperative's KES payout.
10. **8:30 Compliance.** Review the self-trade alert. **Admin opens Sale 50.**
    Set the limit and show the refused order. Halt and resume.
11. **9:30 Market data and traceability.**
12. **10:30 Sandbox controls.** Caps, kill switch, **demo clock**. Innovation
    layer only if approved.
13. **11:00 Close.**

---

## F. Scope for the two build days

**Build (Must, plus the Shoulds the story needs):**
- M1–M11 Musts;
- call auction (D2);
- broker orders, risk disclosure and contract notes;
- segregated accounts and daily reconciliation;
- simulated identity checks;
- receipt lookup;
- sandbox caps;
- reports with filters;
- evidence attachments;
- cup scores and tasting notes on lots.

**Cut unless every check above passes:**
- the second commodity (tea or macadamia);
- aggregate limits;
- the compliance dashboard beyond the alert list and outcomes;
- all Coulds: token view, direct sale, SMS preview, pledging.

**Build days:**
- **Sun Dec 6:** domain layer, every state machine, every rule test, seed
  data, the hero flow working through the API.
- **Mon Dec 7:**
  - all screens and labels;
  - the end-to-end test;
  - the backup recording, made with Playwright from the e2e run;
  - DECISIONS.md finalized;
  - the War Room dry run in the evening.

---

## G. Technical choices

| Choice | Decision |
|---|---|
| App | Next.js (App Router) + TypeScript; API through route handlers |
| Database | SQLite via better-sqlite3 behind a small storage port (D28), no ORM. Reset reloads `seed/seed.json`, in about 1 s |
| Audit log | Append-only, enforced by SQLite triggers that reject UPDATE and DELETE on `audit_events`. Reset is the one exception, and it logs itself as event #1 |
| Folders | `src/domain` (pure, no I/O), `src/adapters` (interfaces plus mocks, ~600 ms delay), `src/server` (services, permissions), `src/app` (UI) |
| Tests | **Vitest** for each rule and state machine (56 tests); a **Playwright** script (`e2e/hero.e2e.mjs`) drives the whole run of show through the real screens |
| Offline | System fonts, no icon fonts, nothing loaded from a CDN or any other host. Once `npm install` has run, the demo needs no network. Run with `npm run demo`; needs Node 20+ |
| Branding | Neutral interface. No UTribe styling on KDCM screens; footer reads "Concept demonstrator by UTribe" |

---

## H. Still needed from people (configuration, not code)

| Item | From | Default until then |
|---|---|---|
| Investor compensation levy rate | Robert | 0.01%, labeled "rate to confirm" |
| Go-ahead for the innovation layer (token view) | Chimezie | Not built |
| Robusta grade names; Kefa's grades and schemes | Kefa | D6 placeholders |
| Fee allocation (D12) | Clara or Kefa | As in D12 |

---

## I. Sign-offs and build decisions (added during the build)

### Sign-offs, decided on Chimezie's delegation

| Item | Decision | Why |
|---|---|---|
| D1–D4 | Adopted as written | Each fixes a contradiction that would otherwise break the run of show |
| D12 fee allocation | Adopted | Mirrors common exchange practice; one config change if partners differ |
| Levy rate | 0.01% placeholder, labeled "rate to confirm" on every fee line | Matches the CMA levy on Kenyan equities; replaced when Robert confirms |
| Innovation layer (token view) | A Could. Built only after every Must and Should passes, off by default, never shown unless switched on in the room | Keeps the regulated story first; the PRD's risk table asks for exactly this |
| Code reuse | This codebase is a demonstrator only; the real product will not inherit it | Choices below favor clarity and speed over production concerns |

### D27 Failed settlement returns stock
The inventory state machine gains `traded → available` ("settlement
failed"). Without it, D14 can't return a failed trade's stock to the seller.

### D28 Storage
The domain reads and writes through a small `Store` interface
(`src/domain/store.ts`). Tests use an in-memory store; the server uses SQLite.
This replaces the PRD's "SQLite through an ORM". An ORM adds setup with no
benefit for a throwaway demonstrator.

### D29 Refusals are kept
- A refused order is stored with status `rejected` and its reason, so it
  appears in order history and the audit trail.
- The server also logs every other refused command as an audit event.

### D30 A listing reserves the whole inventory record
A lot listed for fewer bags than it holds is still fully reserved until the
listing ends. Nothing in the demo lists part of a lot.

### D31 Robusta inspection also needs a cup score
The KDCM quality inspection requires a cup score for both categories, in the
style of a Q-Robusta score. This keeps one inspection scheme. Kefa's
requirements may split it into two schemes later, as configuration.

### D32 Funds holds
- A bid holds `bid price × bags + buyer fees`.
- When the auction clears at a lower uniform price, the order hold is
  released and a trade hold is placed for the actual `buyerTotal`.
- Payment confirmation captures the trade hold.

### D33 Seed history is generated by the domain itself
`seed/build.ts` replays four weekly sales (Sales 45–48, Nov 10 to Dec 1)
through the real commands, then writes `seed/seed.json`. Every seeded record
therefore obeys the same rules and has an audit trail, so traceability works
for old lots as well as the hero lot. A second warehouse, Thika Bulk Stores,
has a suspended licence, so rule 2 can be shown.

### D34 Demo users and the role picker
- There is no login. A picker in the top bar sets a cookie naming the demo
  user, and each role's workspace opens on choosing it.
- Any workspace can be browsed as any user. When the user's role differs, the
  page shows the role's default persona with a note, and every action is still
  checked on the server, so a refused action is refused for real.

### D35 The demo clock
- The market runs on a stored clock, not the laptop's clock. Reset sets it to
  Tue Dec 8, 2026 09:00 EAT, so every deadline and expiry on screen is the
  same in every rehearsal.
- "Advance one working day" (Sandbox controls) moves it forward and runs the
  time rules: certificate and listing expiry, and T+5 settlement failure.

### D36 Simulated delay
Adapters wait 600 ms by default, so each "Simulated" step visibly takes a
moment. `KDCM_ADAPTER_DELAY_MS=0` turns it off for tests.

### D37 Backup recording
`e2e/recordings/kdcm-run-of-show.mp4` is the scripted browser run of the whole
run of show, about 2.5 minutes, with no sound. It is made by
`npm run e2e:record` against a running server, so it can be remade after
any change.

### D38 Landing page
- `/` is now a public landing page. "Access KDCM" opens the demo at `/start`,
  the presenter's journey map that used to be the home page.
- Its figures (bags, value, average AA price, participants, sales held) are
  read live from the demo market. Its images are screenshots of the app
  (`public/landing/`, remade by `e2e/landing-shots.mjs`), and the backdrop is
  drawn in SVG, so it needs no photos and works offline.
- It keeps the demo banner and the "Concept demonstrator by UTribe" footer
  line, and has no other UTribe branding.
- The name shown is "Kenya Digital Commodity Exchange Market", as asked; the
  app's top bar now uses the same name.

### D39 Membership onboarding (demo only, nothing stored)
- `/membership` lists six membership types, one for each participant role in
  the demo: producer (PM), trading (TM), broker (BM), warehouse service
  provider (WSP), certification service provider (CSP) and settlement bank
  (SB). Clients of brokers and exchange staff are explained, not applied for.
- Modelled on the structure of an established exchange's membership programme:
  each type has a scope, requirements, documents, a processing fee, admission
  and annual fees, a review period, then training and a member ID.
- `/membership/apply` is a seven-step application: type, organization, people,
  settlement account (not for banks), documents, declarations, review.
  Validation runs on each step and enforces formats (KRA PIN, phone, ID,
  SWIFT) and rules: minimum net worth (TM, BM), two signatories, ownership of
  100%, a settlement account in the registered name, and a signer who is a
  signatory.
- The application lives in the browser only. Nothing is written to the
  database; files are never uploaded; the checks on submit (registry, KRA,
  identity, sanctions, regulator licence, settlement account) are simulated.
- Fees and thresholds are illustrative. Regulators are named only to show
  which check each type needs; no real licence numbers are used.

### D40 Hosting on Vercel
- `package.json` pins Node `22.x`. With an open range, Vercel picked Node 26,
  which better-sqlite3 11 cannot build against.
- On Vercel (`VERCEL` is set) the database lives in the temp folder, since the
  project folder is read-only; `KDCM_DATA_DIR` overrides the location
  anywhere. The seed is imported into the server bundle instead of read from
  disk, so it is always deployed.
- A Vercel deployment is for previews only: each server instance has its own
  copy of the demo, which resets on a cold start. The live demo runs locally.
  A shared hosted database would remove this limit if a public link is ever
  needed for the full run of show.

### D41 Daily price limits
- Each contract has `priceLimitPct` (10% in v1). A bid must lie within that
  fraction of the grade's last price **before today** (EAT), with the band
  rounded inward to the price step. Today's trades do not move today's band.
- Failed trades are not a reference. With no reference trade, or a limit of 0,
  there is no band.
- The check runs right after the price-step check. A refused order is kept
  with `rejectCode: "price_limit"` and the reason, which names the band and
  the reference price.
- The limit is part of the contract, so changing it needs a new contract
  version and CMA approval (rule 10). Idea taken from GCX's minimum and
  maximum prices; the rule and wording are KDCM's.

### D42 Market board, symbols, status and ticker
- Symbols read category, grade and delivery centre: `ARA-AA-NBO` is Arabica AA
  delivered at Nairobi. Warehouses carry a centre code. Every grade a current
  contract permits has a row, traded or not.
- The board (on `/market`) shows the last price, the change from the symbol's
  previous trade (with ▲/▼ and a sign, never color alone), the last 8 prices,
  the last trade date, today's limits and open listings.
- The market status is OPEN when a session is open, HALTED when sessions are
  halted or the kill switch is on, and CLOSED otherwise. Trading hours are
  shown as text; the demo clock does not enforce them.
- A ticker of last prices runs under the app's navigation and on the landing
  page. It pauses on hover and focus, and does not move for people who ask
  for reduced motion.

### D43 Buyer default, public notices and members register
- Under the coffee regulations a buyer pays within 5 working days and can be
  suspended if it does not. When a settlement fails with the **payment still
  outstanding**, the buyer is declared in default: suspended with the reason,
  open bids cancelled, stock returned to the seller (as before), and the audit
  event `participant.defaulted` written. If the buyer paid and delivery
  failed, the buyer is not in default.
- The seed adds Tana Coffee Exporters Ltd, which bought KD-0424 in Sale 48
  (Dec 1) and never pays. Its prompt date is Tue Dec 8, so **Advance one
  working day** on the sandbox page declares it in default during the demo.
- `/notices` is a public feed of admissions, defaults, suspensions,
  reinstatements, halts, the kill switch and contract approvals. It is
  generated from records and the audit log, so it cannot disagree with them.
  Members admitted before the audit history use their identity-check date.
- `/members` is the public register: member IDs by type (`KDCM-PM-001`, using
  the D39 codes), region and status, searchable. Rejected applicants and
  exchange staff are not listed; personal contacts are not shown.

### D44 Regulations in practice
- `/regulations` maps 14 Kenyan requirements to the KDCM control that
  enforces each, with live evidence counted from records and the audit log
  (refusals by code, settlements within T+5, defaults, halts, audit events)
  and a "try it" link.
- Refusals are counted from rejected orders (`rejectCode`) and refused
  commands in the audit log (`after.code`), so the numbers change as the room
  watches the demo.
- Each row says whether the rule is enforced in the platform, enforced with
  the external system simulated, or partly covered. Two rows are honest
  "partly": suspicious-transaction reporting to the FRC and data protection.
- The summaries are plain language for discussion and are labelled "to be
  confirmed with counsel".

### D45 Menus on phones
- Below the `md` breakpoint (768 px) both headers collapse into a hamburger
  menu. The public site's menu lists its sections and the public exchange
  pages. The app's menu holds the demo-user picker, the demo clock, Reset demo
  and every screen; the header keeps the clock and any kill-switch badge in
  view.
- The menu closes on navigation, on a link tap, on Escape and on the close
  button. It renders its contents only while open, so the desktop controls
  keep their single test IDs.

### D46 "Access KDCM" intro
- Every **Access KDCM** button (landing hero, header, closing band, phone
  menu) opens `/start?intro=1`. The page renders underneath while a
  full-screen intro plays for about 4 seconds: the logo spins in, a light
  sweep crosses the screen, four status lines tick off with counts from the
  live demo data, then the panel sweeps up to reveal the page.
- Other ways to reach `/start` (the app menu, "See it in the demo") stay
  instant. Click or any key skips the intro. The address becomes `/start`
  once it ends, so a reload does not replay it.
- With reduced motion requested, the intro is shorter (about 1.6 seconds) and
  fades instead of sweeping. The browser test skips the intro; the backup
  recording plays it.

### D47 Prefilled membership applications
- Typing mock data live is slow and risks validation errors in front of the
  audience. Each persona's sample now fills the **whole** application,
  declarations and the signer included, so the presenter only presses
  Continue. This replaces D39's sidebar button, which left the declarations
  to be ticked by hand.
- Three ways in: "Try with sample data" on the overview cards
  (`/membership/apply?type=…&prefill=1`), "Prefill as …" on each type card,
  and "Prefill form" in the header of every later step.
- A banner says the form is prefilled and offers Clear. The declarations
  page notes that they were ticked for the demo. Validation is unchanged, so
  an edited field is still refused.

### D48 Adding a commodity through configuration
- Coffee was configured as data, but there was no clear path for a new
  commodity: the pieces lived on separate screens, and some screens said
  "Coffee" in code. Exchange admin now has **Add a commodity**, a guided form
  that creates everything in one step (`commodity.onboard`): the commodity
  (name, 2–4 letter code, trading unit, kg per unit), a category with its
  grades and code, quality parameters with ranges, the required
  certification (an existing scheme, or a new grading scheme built from the
  parameters), and the contract specification as draft v1.
- The contract follows the normal path: submit to the CMA, record the
  approval (both simulated). Only then does it trade. On its **first**
  approval it is added to the sandbox's open contracts, and its symbols
  appear on the board. Symbols read category code, grade, delivery centre:
  `MZW-G1-NBO` is white maize Grade 1 at Nairobi.
- Quality ranges are per category: the same key (moisture) can be 9–12.5%
  for coffee and 0–13.5% for maize, and intake and grading check the lot's
  own category.
- Prices stay in US$ per trading unit for every commodity, as for coffee;
  payouts are still converted to KES. Grain is often priced in KES; that is a
  configuration choice to make with Kefa, not built here.
- Screens no longer say "Coffee" in code: commodity names and units come from
  configuration, and cup score and tasting notes appear only for categories
  that configure a cup score. Cooperatives can record a delivery of any
  configured product.
- **Prefill: Maize** fills the form with illustrative figures loosely based on
  the East African maize standard; they are to be confirmed before any real
  use. The coffee run of show is unchanged; maize is an optional step 14.

### D49 Funding a trading account, and withdrawals
- The pre-trade funds check already existed: a bid needs price × bags plus
  buyer fees within the available balance (balance less funds held), and an
  accepted bid holds that amount. What was missing was the funding around it.
- **Deposits.** Each buyer sees the exchange's segregated client-funds account
  and a payment reference, its ID in the members register (for example
  `KDCM-TM-001`). A demo button stands in for the bank transfer arriving; the
  settlement bank matches the reference and credits the account. Every
  movement is a ledger entry, so the bank's daily reconciliation still agrees.
  Brokers see each client's reference; clients fund their own accounts.
- **Funds on the bid form.** The available balance and the bags it covers at
  the reserve price, fees included, with a link to add funds. A buyer with
  nothing available sees "Fund your account to start bidding".
- **Statement.** Deposits, trade payments, sale proceeds, refunds, fees and
  withdrawals, with the balance after each.
- **Withdrawals.** Withdraw all (the available balance less the fee, filled
  in) or a partial amount, only to a bank account registered at admission.
  The funds are held as soon as the request is made, so they cannot be bid at
  the same time. A six-digit one-time code confirms the payout; a simulated
  authenticator shows it in the demo. A wrong code is refused and counted; the
  third cancels the request and releases the funds. Held funds can never be
  withdrawn, and a suspended member cannot withdraw. The flat fee (US$15) is
  illustrative and set in configuration. Withdrawing USD to a KES account
  shows an indicative KES amount; the bank converts at its own rate.
- All bank details are illustrative and labelled as not real.

### D50 Sealed reserve prices (PRD v2, change 1)
- **Who sees a reserve.** The seller, the seller's agent (a broker authorized
  for that seller) and the exchange (admin and compliance). Nobody else: not
  buyers, buyers' brokers, the settlement bank or the public, before or after
  the sale. The signed-in user's own role decides, not the persona a
  workspace happens to show, so opening the cooperative or admin screens as a
  buyer shows "Sealed".
- **Removed from buyer views.** The catalogue's reserve column and "Max
  reserve" filter (replaced by today's price limits), the lot page's reserve
  (shown as "Sealed"), and the funds panel's "bags at the reserve" (now at
  today's reference price). Bidder screens never received the seller's
  resting offer.
- **Enforced on the server.** Exports now need a signed-in admin or
  compliance user: they were open to anyone and the audit export's
  before/after records carry every reserve. The audit screen shows statuses
  only. A test checks that a sealed listing has no reserve field at all.
- **Continuous trading fills at the bid price** (amends D11). Filling at the
  resting offer would have printed the reserve as the trade price. A bid at or
  above the reserve fills at its own price; a lower bid rests silently.
- **Bid limits never come from the reserve.** They already used the grade's
  last price before today (D41). A contract can now also set a reference
  price for grades that have not traded yet.
- **Bids below the reserve** are accepted like any other valid bid, with no
  message. At close each listing gets a sale result: sold (clearing price and
  bags) or not sold. Buyers and market data see "Sold at US$X" or "Not sold"
  and nothing else; the seller and the exchange also see the best bid, the
  reserve and the gap. An unsold listing stays published for the next sale
  until it is withdrawn or expires.
- **Seller decision window** (a contract setting, off by default; the coffee
  rules are to confirm). When on, a call-auction lot whose best bid is below
  the reserve waits for the seller for the set minutes, with the bids and
  their funds still held. Accepting fills the best bid(s) at that price;
  declining, or letting the window lapse when the demo clock moves, ends it
  as not sold and releases the funds.
- **Changing a reserve.** The seller or its agent can change it until the
  catalogue closes, which we take to be when the next sale opens. Each change
  is audited, with the value kept out of the audit screen.

### D51 Participant notifications (PRD v2, change 3)
- **A fixed event catalogue**, one entry per row of the PRD's table that the
  demonstrator has: membership decisions and suspensions, lot received,
  certification updates (including a once-only warning 14 days before
  expiry), receipts issued or transferred, lot listed, sale open, bid
  accepted or refused, lot sold or not sold, payment due, confirmed or
  overdue, stock released, payout sent, deposits and withdrawals, one-time
  codes, and halts, the kill switch and defaults. Financing and
  reconciliation events join with D52 and D53.
- **Raised by the audit log.** Each event lists the audit actions that raise
  it. Every write already records an audit event (rule 12), so the message
  is written in the same transaction as the change: a change cannot happen
  without its notice, and a refused command sends nothing. The seeded history
  therefore comes with its messages.
- **Configuration, not code.** Channels, recipients (chosen from the event's
  recipient rules, such as depositor, warehouse, seller, winning bidders) and
  the mandatory flag are held in configuration and edited on Exchange admin,
  Notifications. The rules that find the recipients are code.
- **Mandatory events** (money, obligations, suspensions, halts and one-time
  codes) cannot be switched off. Members switch optional ones per channel on
  their Messages page and choose English or Kiswahili. Swahili templates exist
  for the money and market events; others fall back to English.
- **Channels.** In-app (the bell and Messages page), and email and SMS through
  a simulated provider: the delivery log records recipient, channel, address,
  attempts and status. To show retries, the simulated provider refuses the
  first email attempt of every tenth delivery. Failed deliveries are retried
  whenever the demo clock moves, or on demand; after three failed attempts a
  delivery is flagged for the exchange. One-time codes go by SMS only and are
  never kept in the inbox.
- **Confidentiality.** Each message is built for its recipient. Only the
  seller's sale-result message carries the best bid and the gap to the
  reserve; a test checks that no buyer or broker message mentions a reserve.
- **Not built:** the daily digest and WhatsApp (PRD "should" and "could").
  The SMS provider and sender ID are open questions; the addresses shown are
  illustrative.

### D52 Automatic daily reconciliation (PRD v2, change 2)

- **Replaces the manual button.** The settlement bank's "Run reconciliation"
  card is now a summary that links to a Reconciliation screen. The run
  starts by itself at the cut-off (17:00 EAT, configurable) of every working
  day the demo clock passes, with the system as the actor, so no one has to be
  logged in. Finance or the bank can also run it on demand.
- **A simulated statement feed.** Every cash movement the bank makes (incoming
  transfers, withdrawals, the withdrawal fee and the trade fee sweep) adds a
  bank statement line with a camt.053-style raw record. The feed starts on
  Dec 8 at 08:50 with an opening balance equal to the ledger; everything before
  was reconciled and signed off (run RC-2026-000000 for Dec 7).
- **Five checks**, each with a pass or break and the items behind it:
  cash (each statement line against a ledger entry by reference and amount,
  exact first, then within US$1 and one working day; duplicates by bank
  reference; ledger movements missing from the statement), client funds
  (members' balances and holds against the segregated account, the difference
  explained by open cash breaks), settlement (payment and release legs, and
  trades within one working day of their deadline), receipts against
  warehouse stock, and fees and levies (fees calculated against fees swept;
  the investor compensation levy remitted within 15 days).
- **Auto-credit.** A transfer that quotes a member ID is credited by the run.
  One with any other reference can no longer be credited with one click: it
  becomes an "unmatched credit" break.
- **Two people for every fix.** The bank (or exchange finance) proposes a fix
  with a reason: credit a member, return to the sender, void a bank line,
  post an adjusting entry, or explain. A different person in exchange finance
  or compliance approves it; only then does money move, always as a new
  entry, never an edit. The proposer cannot approve their own fix (checked in
  the command, not just hidden on screen). Breaks whose cause goes away
  (a trade settles, a receipt is issued) clear themselves on the next run.
- **Sign-off** of a day is refused while any break raised up to that run is
  open or awaiting approval.
- **Alerts.** A break of US$1,000 or more, or one open three working days,
  sends the mandatory "reconciliation break" message to exchange finance and
  compliance. The message names the break type and reference only; amounts
  and member names stay on the screen.
- **Who sees it.** Exchange admin and finance, compliance and the settlement
  bank. A new persona, Mercy A. (exchange finance), is an admin user so the
  demo can show a proposer and a different approver. Breaks and statement
  lines export as CSV for the exchange.
- **Seeded breaks** so the first run has something to show: a US$4,800
  transfer from Mombasa quoting "KDCM-TM-02", a fee sweep line the bank sent
  twice, and a receipt in the registry for stock already released (KD-0381).
- **Placeholders to confirm** with KDCM and the bank: the cut-off time, the
  tolerance, the alert thresholds, the levy remittance period and the
  statement format.

### D53 Warehouse receipt financing, March phase (PRD v2, change 4)

- **KDCM does not lend.** Lenders decide, set the interest and carry the
  credit risk. KDCM records the pledge (lien), values the collateral from its
  own prices, blocks dealing in pledged receipts and pays the lender first.
- **Financing member.** A new role, "lender", with its licence and its own
  loan-to-value limit inside the exchange maximum. Two invented lenders:
  Kilele Agri Finance Ltd (Wanjiru N., 60%) and Ziwa Microfinance Bank
  (Otieno P., 50%). The membership pages gain a seventh type, Financing
  member, with licence evidence and due diligence.
- **Request, consent, approval.** The receipt holder offers one receipt to
  one lender and records consent for that lender to see it; the consent
  reference is kept. Eligible: issued, unencumbered, held by the borrower,
  stock available, every certification current, no open listing or other
  request. The lender approves with its loan agreement reference (it may
  approve less than asked) or declines with a reason; the borrower may
  withdraw a request. Approval re-checks eligibility, the limit and the caps.
- **The lien.** On approval the receipt becomes "pledged" (with the pledge as
  its encumbrance) and the stock "pledged". A pledged receipt cannot be
  listed, cancelled, transferred or pledged again. A receipt offered for
  pledge cannot be listed either.
- **Limits.** Collateral value = bags × KDCM reference price × (1 − haircut).
  The reference price is one the exchange publishes for collateral, else the
  grade's last cleared price, else the contract's reference price. Haircuts by
  grade (AA and AB 10%, PB 15%, C 20%, others 25%) and the 60% maximum are
  configuration. Sandbox caps: US$150,000 pledged in total, US$60,000 per
  borrower.
- **Amount due** is what the lender reports (principal plus its own
  interest); KDCM calculates no interest.
- **Monitoring.** Live pledges are revalued once a working day when the demo
  clock moves, or on demand. Above 75% loan-to-value the pledge goes on value
  alert with 5 working days to top up or repay, and a surveillance alert is
  raised; it clears when the value recovers. Borrower and lender are reminded
  5 working days before maturity. Both alerts are mandatory notifications
  (in-app, email, SMS).
- **Endings.** Sale before maturity: the lender consents, the borrower lists
  the lot, and settlement pays the lender's claim first and the balance to the
  seller, then releases the lien. If the claim exceeds the proceeds of a full
  sale, the lien is released and the remainder is unsecured between lender and
  borrower; after a partial sale the rest stays pledged. A listing that ends
  unsold, or a failed settlement, returns the lot to pledged. Cash repayment:
  the lender confirms and the lien is released.
- **Lender view.** A lender sees only pledges and requests addressed to it;
  any other pledge reads as not found. The receipt check gives any approved
  lender a receipt's lot, grade, bags, warehouse and whether it is pledged or
  offered, never the holder or the lender, and each check is audited.
- **Reconciliation** (D52) counts pledged receipts and stock in the
  receipts check.
- **Not built (sandbox phase and later):** loan payouts through KDCM,
  default and enforcement sale, top-up of collateral, registration and
  financing fees, a lender API and reporting to lenders and the CMA. The
  pilot lender, its limits and the Warehouse Receipt System Act's treatment
  of pledges are open questions; every figure here is a placeholder.

### D54 No user chosen means a public visitor

- Opening any link without choosing a demo user used to fall back to the
  KDCM operations desk (administrator), so a visitor saw restricted data such
  as sealed reserves. With no user chosen, the app now treats the visitor as
  the public: reserves stay sealed, restricted screens (reconciliation) stay
  closed, role workspaces are shown read-only with a note, and every command
  is refused until a user is chosen in the top bar.
- Clarity fixes from the post-release review: bank lines received since the
  last run read "Awaiting tonight's run", not "Unmatched"; collateral values
  name the sale the price comes from and explain the gap between the 60%
  lending limit and the 75% alert; the buyer catalogue explains how today's
  price limits are set.
