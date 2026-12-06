# What to take from GCX for the KDCM demo

**Date:** Sun Dec 6, 2026 · **For:** Chimezie and the build team · **Demo:** Tue Dec 8

**The client's ask:** "Showcase a platform you have already (exchange) and the
practicality of applying the commodity regulations."

**Bottom line:** GCX is mostly a well-presented public website for a working
exchange. Its strongest ideas are about *looking and behaving like a live,
rule-bound market*. These are:

- contract symbols for every commodity, grade and delivery centre;
- a market board and a ticker;
- an open or closed market status, with trading hours;
- daily price limits;
- a published register of members and brokers;
- public default notices;
- AML/CFT rules;
- a USSD channel for farmers.

KDCM already does more underneath than GCX shows: certification, traceability,
contract versioning, a call auction, delivery versus payment and an audit log.
What KDCM lacks is that *exchange feel*, and a screen that proves each
regulation is enforced. The three builds recommended for Dec 7 close exactly
that gap.

**Update, Dec 6:** A to E are built (DECISIONS D41 to D44): the regulations
map, the market board with symbols, status and ticker, daily price limits,
buyer default, public notices and the members register. F (AML/CFT
monitoring) is next.

---

## 1. What GCX has

Crawled on Dec 6, 2026: 25 public pages, plus live market data from GCX's data
service.

| Area | What GCX shows | Notes |
|---|---|---|
| Contract symbols | Every contract is commodity × grade × delivery centre, e.g. `GWAWM2` = white maize, grade 2, delivered at Wa | 61 contracts, 10 delivery centres, 7 commodity types |
| Market data board | Symbol, commodity, grade, delivery centre, price, change, trend, last trade date. A market status pill (OPEN or CLOSED). Filter by commodity | Prices in GHC per metric ton |
| Ticker | A scrolling strip of last prices, "as at" each contract's last trade date | Also on the home page |
| Contract specifications | Contract size, trading hours (Mon–Fri 9:00–15:00), delivery months, **minimum and maximum price** per commodity, downloadable specification | The price band is a market-integrity control |
| Market by delivery centre | Volume traded per delivery centre for each commodity | |
| Membership | Five types: Trading, Broker, **Associate** (smallholders; 12 months, 2 simple commodities), Institutional, Financial institution (trades only through a broker) | KDCM now has six types (D39) |
| Rules | Eligibility, admission (decision with reasons within 15 working days), rights, **termination, declaration of default, a published notice of default**, suspension, fines, appeal | Default and suspension need approval from the regulator (the SEC in Ghana) |
| Public registers | A **membership list** and a **broker directory**, each searchable | |
| AML/CFT | CDD and EDD, transaction monitoring, suspicious transaction reports to the FIC, record keeping, training, a compliance officer. **Thresholds**: enhanced due diligence above GHS 10,000, cash reports above GHS 5,000. Self-assessment forms | |
| Services | Certified warehouses (cleaning, drying, grading), a quality guarantee, **T+1 settlement** backed by pre-trade cash deposits, daily price dissemination by **SMS**, delivery within 2 days, dispute resolution, training | |
| Inclusion | **USSD trading** by dialling a short code: register, sell, buy, upgrade to membership; works on any phone | The headline feature on GCX's home page |
| Finance | Warehouse receipts as **collateral for bank loans** and input credit | Listed as a member benefit |
| Transparency | Right to Information portal, annual reports, partners | Specific to a public body; not relevant to KDCM |

## 2. Kenya's rules the demo should be seen to apply

These come from research on Dec 6. The wording should be confirmed with
counsel before it is quoted to the client.

| Instrument | What it requires (plain words) | Where KDCM stands |
|---|---|---|
| Capital Markets (Commodity Markets) Regulations, 2020 (LN 41/2020) | Exchanges are licensed by the CMA. Only **licensed warehouses and operators** may be used for trading. The platform is **integrated with the central registry** of warehouse operators under the Warehouse Receipt System Act. Brokers pay an annual regulatory fee | Enforced: rule 2 refuses an unlicensed warehouse; receipts come from the (simulated) registry |
| Capital Markets (Coffee Exchange) Regulations, 2020 (LN 40/2020) | The CMA licenses and supervises the coffee exchange and coffee brokers. The exchange keeps an **online portal showing samples, quality and quantity** to buyers. Brokers file a certified **net capital** statement through the exchange. Settlement goes through a **Direct Settlement System**. Licensing disputes go to the Capital Markets Tribunal | The portal exists: the lot page shows quality, cup score and certificates; net capital and the DSS name are not shown |
| Crops (Coffee) (General) Regulations, 2019 (LN 102/2019) | Auction proceeds are paid **through the Direct Settlement System**. **Buyers remit within 5 working days** of the sale; **the DSS pays growers within 5 working days** of receiving the money. A buyer that fails to remit by the prompt date **can be suspended from trading** | T+5 delivery versus payment is enforced; the buyer's suspension on default is not |
| Warehouse Receipt System Act, 2019 | The Warehouse Receipt System Council licenses warehouse operators, graders and inspectors; receipts are issued through a central registry | Licence status is enforced; the registry is simulated |
| Capital Markets (Licensing Requirements) (General) Regulations, 2025 | New licensing framework. Existing licensees must meet any added requirements within 12 months, by **about Dec 11, 2026** | Timely: three days after the demo |
| Proceeds of Crime and Anti-Money Laundering Act (and the 2023 Regulations) | Reporting institutions monitor unusual or large transactions and file **suspicious transaction reports with the Financial Reporting Centre**. The CMA supervises capital-market firms | Partly enforced: identity checks at onboarding and a self-trade alert; no monitoring for large or unusual transactions and no report workflow |
| Data Protection Act, 2019 | Lawful processing and consent | Covered by the membership declaration |

## 3. Gap analysis: take, adapt or skip

Value is how much the feature serves the client's two asks: *exchange feel*
and *regulation in practice*.

| # | Feature (source) | Value | Effort | Recommendation |
|---|---|---|---|---|
| A | **Regulatory compliance map with live evidence.** Each Kenyan provision → the KDCM control that enforces it → live counts from the audit log (e.g. "3 orders refused: warehouse not licensed") → a "try it" link | Very high: answers "practicality of applying the regulations" in one screen | Medium | **Build Dec 7** |
| B | **Market board, symbols and ticker** (GCX market data and ticker). Symbols per grade and delivery centre (e.g. `KNB-AA`), last price, change, last trade date; a market OPEN/CLOSED pill with trading hours; a ticker on the landing page and in the app header | Very high: "a platform you already have" | Medium | **Build Dec 7** |
| C | **Daily price limits** (GCX minimum and maximum price). A price band in each contract; out-of-band orders are refused with the reason; the band can be changed through contract versioning | High: a market-integrity rule the client can watch work | Low | **Build Dec 7** |
| D | **Default on failed settlement** (GCX rule 2.8, coffee regulations' prompt date). When the T+5 deadline passes, the buyer is declared in default and suspended from trading, a public notice is published, and the stock returns to the seller | High: applies a real coffee rule end to end | Medium | Build if time allows on Dec 7 |
| E | **Public notices and register** (GCX membership list, broker directory, rules 2.5.4 and 2.8.3). A public members register (type code, member ID, status) and a notices feed (admissions, suspensions, defaults, halts, contract versions) drawn from the audit log | Medium-high: transparency | Low | Build with D |
| F | **AML/CFT monitoring** (GCX AML page, POCAMLA). Rules for large or unusual trades → enhanced due diligence alert → a draft suspicious transaction report to the FRC (simulated) on the compliance desk | High for the regulator audience | Medium | Next, after D |
| G | **Farmer USSD/SMS view** (GCX USSD). A phone mock-up: a farmer dials a (fictional) code, checks today's AA price and the cooperative's lot status, and gets an SMS when the DSS pays out | High wow; strong inclusion story for Kenya | Medium | Stretch; good for a second meeting |
| H | Receipts as loan collateral (GCX benefits) | High for cooperatives | High | After the demo |
| I | Quality dispute and re-inspection (GCX disputes) | Medium | Medium | After the demo |
| J | Associate (smallholder) membership tier | Low-medium | Very low | A configuration change to D39 |
| K | T+1 settlement (GCX) | — | — | Skip. Kenya's coffee rule is 5 working days, and KDCM's window is configuration. Say so in the room |
| L | Right to Information portal, partners, tenders, school feeding | — | — | Skip: specific to Ghana or to public bodies |

**Not to copy:** GCX's text, data, branding or its members' contact details. We
take ideas only, built in KDCM's own design on KDCM's illustrative data.

## 4. Where KDCM already goes beyond GCX

Worth saying out loud in the demo:

- **Traceability to the factory.** Every lot carries its cooperative, factory,
  grade, cup score and certificates. GCX shows grade and location only.
- **Certification schemes as configuration**, added live with no code.
- **Contract versioning with regulator approval.** Old listings keep their
  version.
- **Call auction** with one uniform clearing price, plus continuous trading.
- **Delivery versus payment** in the demo, with the cooperative's KES payout on
  screen.
- **Sandbox controls**: caps, a kill switch and a demo clock that runs the time
  rules.
- **Append-only audit log**: the database refuses to edit history.

## 5. Proposed change to the run of show (after A–C)

1. Open on the landing page: the ticker and the market status pill. Then the
   **market board**: "this is the exchange".
2. Run the hero lot as today.
3. Show a refused out-of-band bid **(C)** next to the refused tick-size bid.
4. Close on the **compliance map (A)**. Each regulation shows the control, the
   live evidence from what the room just watched, and a "try it" link. This is
   the "practicality of applying the regulations" moment.

## Sources

- GCX: [home](https://www.gcx.com.gh/), [market data](https://www.gcx.com.gh/market-data), [commodities](https://www.gcx.com.gh/commodities), [ticker](https://www.gcx.com.gh/ticker), [membership](https://www.gcx.com.gh/membership), [membership application](https://www.gcx.com.gh/membership/application), [services](https://www.gcx.com.gh/services), [AML/CFT](https://www.gcx.com.gh/services/aml-cft), [USSD](https://www.gcx.com.gh/ussd-register)
- [Capital Markets (Commodity Markets) Regulations, Kenya Law](https://new.kenyalaw.org/akn/ke/act/ln/2020/41/eng@2022-12-31)
- [Capital Markets (Coffee Exchange) Regulations, Kenya Law](https://new.kenyalaw.org/akn/ke/act/ln/2020/40/eng@2022-12-31) and [KASIB copy](https://www.kasib.co.ke/Docs/Capital%20Markets%20Coffee%20Exchange%20Regulations%202020.pdf)
- [Crops (Coffee) (General) Regulations, Kenya Law](https://new.kenyalaw.org/akn/ke/act/ln/2019/102/eng@2022-06-09)
- [CMA: compliance with the Coffee Exchange Regulations](https://www.cma.or.ke/cma-chairman-to-position-capital-markets-to-support-national-government-agenda/) · [CMA regulatory framework](https://www.cma.or.ke/regulatory-framework/)
- [Business Daily: coffee farmers' pay delays](https://www.businessdailyafrica.com/bd/markets/commodities/coffee-farmers-lament-three-month-pay-delay--4568342) · [Kenya News: suspension over farmers' dues](https://www.kenyanews.go.ke/state-suspends-coffee-firm-over-farmers-dues/)
- [Mondaq: Capital Markets (Licensing Requirements) Regulations, 2025](https://www.mondaq.com/commoditiesderivativesstock-exchanges/1791756/kenyas-new-capital-markets-licensing-framework-the-capital-markets-licensing-requirements-general-regulations-2025) · [Bowmans](https://bowmanslaw.com/insights/kenya-capital-markets-licensing-regime-overhauled-what-market-participants-need-to-know/)
- [Proceeds of Crime and Anti-Money Laundering Act, Kenya Law](https://new.kenyalaw.org/akn/ke/act/2009/9/eng@2019-01-18) · [Chambers Fintech 2026, Kenya](https://gpg-pdf.chambers.com/fintech-2026/470/)
