# KDCM concept demonstrator PRD

Dec 4, 2026 · \@Chuta

## About this document

This is the build specification for the KDCM concept demonstrator, to be
shown to Kefa and the venture partners on **Tuesday, December 8, 2026**.
It merges two drafts: the War Room demo PRD and Clara\'s concept
demonstrator PRD (v0.1).

  -----------------------------------------------------------------------
  Item                 Value
  -------------------- --------------------------------------------------
  Version              1.0 (build-ready)

  Working name         KDCM, Kenya Digital Commodity Market. Not
                       confirmed by the venture

  First commodity      Coffee

  Product owner        Clara Situma, Product Lead

  Program lead         Chimezie Chuta, Commercial Director and War Room
                       Lead

  Technology lead      Gavin James Marshall, Engineering

  Status               Concept demonstrator. Not approved for production
                       or live trading
  -----------------------------------------------------------------------

**For the coding agent:**

-   Build in priority order: every **Must** before any **Should**, every
    Should before any **Could**.

-   Each module has acceptance criteria written as checks. A module is
    done when every check passes against the seed data.

-   Put business rules in configuration and a server-side domain layer,
    never in screens. The product principle in the next section is the
    test.

-   Anything labeled \"simulated\" is a mock adapter behind an
    interface. Never present it as connected.

-   Where this document is silent, choose the simplest option that keeps
    the hero-lot story working, and record the choice in the
    repository\'s DECISIONS.md.

## Summary and product principle

KDCM is a digital commodity-market platform. It connects producers and
cooperatives, warehouses, certification bodies, brokers, buyers,
settlement banks and the exchange operator. It covers the full life of a
trade: registration, certification, warehousing, electronic warehouse
receipts, listing, trading, clearing, settlement and delivery.

The demonstrator follows **one certified coffee lot** from cooperative
to buyer to a paid cooperative. It shows the lot through each
participant\'s own screen, using invented participants and illustrative
data. It takes about 12 minutes to present.

**It must prove five things to Kefa and the partners:**

1.  **We understand the Kenyan coffee trade:** grades, cup scores, a
    sale catalogue, and payment straight to growers.

2.  **We understand the regulated model:** licensed warehouse,
    electronic warehouse receipt, CMA-approved contract, trading,
    clearing, and delivery versus payment within 5 working days.

3.  **We heard Kefa:** products are certified differently, before
    onboarding. Certification schemes and contract specifications are
    configured, not coded, and this is shown live.

4.  **Every participant has a place,** each with its own role and
    permissions.

5.  **The platform is built to extend:** new commodities, certification
    schemes and integrations can be added without redesign.

**Product principle.** KDCM is commodity-agnostic in its architecture
and commodity-specific in its contracts, certification, grading and
delivery rules. Coffee, tea and maize do not share quality standards,
certification processes, storage needs or trading rules. *Build
configurable market infrastructure, not a set of hard-coded commodity
screens.*

## Objectives and success criteria

**The demonstrator must show:**

1.  The coffee commodity lifecycle from end to end.

2.  How certification schemes and quality standards are represented
    digitally.

3.  The link between physical inventory, warehouse records and
    electronic warehouse receipts.

4.  How contract specifications govern listings and trading.

5.  A working electronic spot-trading flow.

6.  A trade moving through clearing, payment, delivery and
    reconciliation.

7.  Role-based access, transaction history and an audit trail.

8.  How further commodities and certification schemes fit without code
    changes.

**The meeting succeeds if Kefa and the partners:**

1.  Follow the full coffee transaction lifecycle.

2.  See certification schemes and contract specifications being
    configured.

3.  Understand how inventory and warehouse receipts underpin every
    listing.

4.  Experience the buyer and seller trading flow.

5.  Follow a trade through simulated clearing, settlement and delivery.

6.  See how participant, warehouse, exchange and admin responsibilities
    are separated.

7.  Name gaps, assumptions and required integrations.

8.  Agree the next phase of product discovery and requirements
    validation.

The demo validates the product concept. It is not evidence of regulatory
approval, operational readiness, or integration with Kenyan public
infrastructure.

## Scope

The demo shows how the market works, not that it is built. Three kinds
of scope:

  ---------------------------------------------------------------------------
  Kind                  What                                  On-screen
                                                              treatment
  --------------------- ------------------------------------- ---------------
  Built: real logic     Participant approval, certification   None needed;
                        rules, inventory states, receipt      say so in the
                        single-use, contract versioning,      close
                        listing eligibility, order matching,  
                        pre-trade checks, limits, fee         
                        calculation, settlement state         
                        machine, audit log                    

  Simulated: mock       Warehouse receipt central registry,   A \"Simulated\"
  adapter               certification body and lab systems,   badge on every
                        settlement bank and payments,         screen element
                        identity verification, CMA approval   driven by an
                        and reporting, token ledger           adapter

  Out of scope          Live trading; real money; real        Not shown
                        registry, lab or bank integration;    
                        legally recognized receipts;          
                        production clearing house; production 
                        surveillance; real token or           
                        stablecoin issuance; derivatives,     
                        futures and options; regulatory       
                        reporting certification; production   
                        mobile apps; production-grade         
                        security and authentication           
  ---------------------------------------------------------------------------

Every screen carries a persistent \"Demo environment: illustrative
data\" banner and the KDCM working name.

## Roles and permissions

Nine roles, eight with their own workspace plus a public page. The
presenter switches roles from a demo user picker in the top bar; no
passwords. The server checks the active role\'s permission on every
action, so a blocked action really is blocked.

  --------------------------------------------------------------------------
  Role                    Seed user     Can do
                          (fictional)   
  ----------------------- ------------- ------------------------------------
  Producer / cooperative  Grace W.,     Register; deliver lots; view
                          Nyeri         certification and warehouse status;
                          Highlands     view inventory; create listings and
                          Coffee        offers; track transactions and
                          Cooperative   payouts

  Warehouse operator      Karibu        Maintain warehouse profile and
                          Warehousing   capacity; record intake (weight,
                          and Dry Mill, grade, moisture, location); send
                          Nairobi       lots for certification; issue
                                        simulated warehouse receipts; record
                                        movements; release stock after
                                        settlement

  Certification officer   Kenya Coffee  View submitted lots; pick the
                          Quality       scheme; record inspection, lab and
                          Services      cup results; attach evidence;
                          (fictional)   approve, reject or request more
                                        information; manage validity

  Buyer / trader          East Africa   Browse listings; view contract,
                          Specialty     quality, certification and warehouse
                          Buyers Ltd    details; place bids; track orders,
                                        trades, payment and delivery
                                        obligations

  Broker / exchange       Rift Valley   Place and manage orders for clients
  member                  Commodity     it is authorized for; view client
                          Brokers       trade history; see client and
                                        position limits; issue contract
                                        notes

  Settlement bank         Highlands     View segregated client accounts;
                          Settlement    confirm payments; run daily
                          Bank          reconciliation
                          (simulated)   

  Exchange administrator  KDCM          Approve participants; configure
                          operations    commodities, grades and
                          desk          certification schemes; create,
                                        version and approve contract specs;
                                        approve listings; open, close and
                                        halt sessions; kill switch; sandbox
                                        controls

  Compliance / risk       KDCM          Set and review limits; review
  officer                 compliance    surveillance alerts; suspend
                                        participants; record investigation
                                        outcomes; run reports

  Public                  Anyone        Market data: prices by grade,
                                        volumes, recent trades
  --------------------------------------------------------------------------

A second buyer, Mombasa Green Coffee Traders, exists in seed data so the
auction has competing bids.

## Demo story

**Scenario:** Nyeri Highlands Coffee Cooperative sells certified lot
KD-0412 (40 bags of AA) to East Africa Specialty Buyers Ltd.

![demo story · one lot, ten steps](media/image1.png){width="6.0in"
height="3.0535706474190727in"}

demo story · one lot, ten steps

The top row is everything that makes the lot tradable; the bottom row is
the sale, ending only when payment and delivery are both confirmed. The
presenter can open the same journey from any role\'s screen.

## Functional modules 1--5: before the sale

Priority is per requirement: **M** must, **S** should, **C** could.
Acceptance checks are written against the seed data.

### M1. Participant registration and onboarding

-   **M** Create participant profiles: organization name, registration
    number, address, contacts, participant type.

-   **M** Assign role and operating permissions; record verification
    status (pending, approved, rejected, suspended).

-   **M** Administrator approves or rejects, with a reason.

-   **S** Simulated KYC check through the identity adapter.

-   **M** Every change writes an audit event.

Acceptance:

-   [ ] At least six participant types exist in seed data.

-   [ ] The administrator can approve and reject a participant.

-   [ ] An unapproved or suspended participant is refused restricted
    actions by the server, with a clear message.

### M2. Commodity catalogue and product configuration

-   **M** Register a commodity, its product categories and units of
    measure.

-   **M** Configurable grades and quality parameters per product
    category, each with type, unit and allowed range.

-   **M** Several certification schemes, linked to the commodities they
    apply to.

-   **M** Product definitions are versioned.

-   **C** A second commodity (tea or macadamia) in seed data.

Acceptance:

-   [ ] Coffee is registered, with Arabica and Robusta as product
    categories.

-   [ ] Kenyan Arabica grades AA, AB, PB, C, E and TT are configured as
    data.

-   [ ] A new certification scheme can be added from the admin screen
    without a code change.

-   [ ] Quality parameters are configured separately from certification
    schemes.

### M3. Certification and quality assurance

-   **M** Certification scheme templates with mandatory and optional
    inspection fields.

-   **M** Record inspection, lab and cup results; certification body,
    inspector, issue date and expiry.

-   **S** Attach evidence: a document or image reference.

-   **M** Statuses: pending, approved, rejected, expired,
    more-information-requested; full history kept.

-   **M** Certification mapper: picking a scheme shows which contract
    specifications the lot qualifies for.

Acceptance:

-   [ ] A lot is not eligible to list until every certification its
    contract requires is approved.

-   [ ] Two schemes show different mandatory fields on the same lot.

-   [ ] Evidence opens from the lot\'s page.

-   [ ] An expired or rejected certification removes listing eligibility
    immediately.

### M4. Warehouse and inventory

-   **M** Register warehouses with licensing status; only licensed
    warehouses can take intake.

-   **M** Intake: weight, bag count, grade, moisture, storage location,
    depositor.

-   **M** Inventory states: available, reserved, pledged, traded,
    released, rejected (see state machines).

-   **M** Movement history for every lot.

-   **M** Issue a simulated electronic warehouse receipt with a unique
    reference, through the registry adapter.

-   **S** Receipt verification: look up a reference and see its status
    and history.

-   **M** Release stock after settlement.

Acceptance:

-   [ ] The warehouse operator receives lot KD-0412 and its record shows
    quantity and quality.

-   [ ] A receipt is issued with a unique reference.

-   [ ] Listing more than the available quantity is refused.

-   [ ] A receipt cannot back two open listings, or be pledged and sold
    at once.

### M5. Contract specifications

-   **M** Each contract specification holds: commodity and category;
    contract ID and version; grade and quality criteria; permitted
    certification schemes; minimum and maximum quantity; lot size and
    unit; price currency and unit (US\$ per 50 kg bag); minimum price
    step; delivery centers; delivery period and terms; fees and levies;
    settlement terms (delivery versus payment, T+5 working days); status
    and effective date.

-   **M** Statuses: draft, submitted to CMA (simulated), approved,
    superseded.

-   **M** Editing an approved specification creates a new version;
    history is never overwritten.

Acceptance:

-   [ ] The administrator creates and approves a coffee contract.

-   [ ] Every listing references one approved contract version.

-   [ ] Changing an approved specification creates version 2; trades on
    version 1 still show version 1.

## Functional modules 6--11: the sale and after

### M6. Listings and market discovery

-   **M** Create a listing from eligible inventory: commodity, grade,
    certification, quantity, warehouse, delivery terms, asking (reserve)
    price, validity.

-   **M** Administrator approves and publishes listings.

-   **M** Sale catalogue with filters: commodity, grade, certification,
    region, warehouse, price, availability.

-   **M** Each listing links to its certification, warehouse receipt and
    contract version.

-   **S** Lot detail shows cup score and tasting notes.

Acceptance:

-   [ ] KD-0412 can be listed once it is certified and receipted.

-   [ ] Buyers can search and open listings.

-   [ ] A listing larger than available inventory is refused.

### M7. Trading and order management

-   **M** Buy and sell limit orders; order book showing bids and offers.

-   **M** Matching mode 1, continuous: price-time priority, partial
    fills allowed.

-   **S** Matching mode 2, call auction: a timed session where orders
    collect and the market clears at one price at close, as at the
    Nairobi Coffee Exchange. Mode is set per contract.

-   **M** Pre-trade checks, server-side: participant approved; seller
    holds an available receipt; buyer has enough funds (simulated bank
    balance); order within trading limits; session open.

-   **M** Trade confirmation with a unique trade reference; order and
    execution history kept.

-   **S** Broker places orders for authorized clients; risk disclosure
    acknowledged before a client\'s first order.

-   **S** Contract note itemizing price, broker fee, exchange fee and
    investor compensation levy (rates in configuration).

Acceptance:

-   [ ] A buyer bids and a seller offers.

-   [ ] Compatible orders match; the trade gets a unique reference.

-   [ ] An order failing any pre-trade check is refused with the reason
    shown.

-   [ ] Order and trade records stay in the audit trail.

### M8. Clearing and settlement

-   **M** A trade creates a clearing record with buyer payment and
    seller delivery obligations.

-   **M** Delivery versus payment: payment confirmation (bank adapter)
    and warehouse release are updated independently; the trade completes
    only when both are confirmed.

-   **M** Settlement deadline T+5 working days, shown as a timeline; a
    trade not complete by then fails.

-   **M** Statuses: pending, processing, settled, failed, disputed.

-   **S** Segregated client accounts at the settlement bank and a daily
    reconciliation run with exceptions listed.

-   **M** Payout to the cooperative shown in KES at the configured
    exchange rate.

-   **M** All settlement activity labeled simulated.

Acceptance:

-   [ ] A trade creates a settlement record showing both obligations.

-   [ ] Payment alone does not complete the trade; delivery alone does
    not either.

-   [ ] On completion the receipt transfers to the buyer and the
    cooperative sees its payout.

### M9. Risk, compliance and surveillance

-   **M** Participant trading limits and position limits.

-   **S** Aggregate limits per commodity or market.

-   **M** Rule-based alerts: self-trade or wash-trade attempt, order far
    from the last price, limit breach.

-   **M** Suspend a participant; halt trading; system kill switch.

-   **M** Append-only audit log of key actions: who, what, when, before
    and after.

-   **S** Compliance dashboard with alert review and recorded outcomes.

Acceptance:

-   [ ] The administrator sets a limit and an order over it is refused.

-   [ ] A seeded self-trade attempt raises an alert.

-   [ ] Halting trading refuses all new orders until resumed.

### M10. Reporting and market information

-   **M** Public market page: price range and average by grade, volumes,
    recent trades.

-   **S** Reports: inventory, certification status, settlement and
    exceptions, participant activity.

-   **S** Filters by commodity and date.

Acceptance:

-   [ ] Dashboard figures match the seeded and demo trades.

-   [ ] The new KD-0412 trade appears in market data and reports as soon
    as it settles.

### M11. Traceability and the optional innovation layer

-   **M** Lot traceability page: region, cooperative, warehouse, grade,
    certifications, receipt, trade, settlement, each with a timestamp
    from the audit log.

-   **C** Innovation switch, off by default: shows the receipt as a
    token on a simulated ledger, with ownership history and a \"pledged
    to lender\" flag. No real tokens. Build only with Chimezie\'s
    go-ahead, after every Must and Should passes.

-   **C** Direct-sale mode priced against the exchange benchmark (Coffee
    Act 2026).

-   **C** SMS-style price alert preview for the cooperative.

Acceptance:

-   [ ] The traceability page for KD-0412 shows every step in order.

-   [ ] With the switch off, nothing token-related is visible anywhere.

## State machines

Implement each as an explicit transition table in the domain layer. Any
transition not listed is refused and logged.

  --------------------------------------------------------------------------
  Entity                 States             Allowed transitions (trigger)
  ---------------------- ------------------ --------------------------------
  Participant            pending → approved pending→approved or rejected
                         → suspended        (admin); approved→suspended
                                            (compliance); suspended→approved
                                            (compliance)

  Commodity lot /        received →         received→in_certification
  inventory              in_certification → (warehouse);
                         available →        in_certification→available (cert
                         reserved → traded  approved) or rejected (cert
                         → released         rejected); available→reserved
                                            (listing published);
                                            reserved→available (listing
                                            withdrawn or expired);
                                            reserved→traded (trade
                                            executed); traded→released
                                            (settlement complete);
                                            available→pledged→available
                                            (lender flag, Could)

  Certification          pending → approved pending→approved, rejected or
                         / rejected /       info_requested (cert officer);
                         info_requested;    info_requested→pending
                         approved → expired (resubmitted); approved→expired
                                            (expiry date passes)

  Warehouse receipt      issued →           issued→encumbered (listed or
                         encumbered →       pledged); encumbered→issued
                         transferred →      (released);
                         cancelled          encumbered→transferred (settled
                                            to buyer); any→cancelled (admin,
                                            with reason)

  Contract specification draft → submitted  draft→submitted (admin);
                         → approved →       submitted→approved (simulated
                         superseded         CMA); approved→superseded (new
                                            version approved)

  Listing                draft →            admin publishes; fills from
                         pending_approval → trades; seller withdraws;
                         published → filled validity date expires
                         / withdrawn /      
                         expired            

  Order                  open →             matching engine fills; owner
                         partially_filled → cancels; pre-trade check rejects
                         filled; open →     
                         cancelled /        
                         rejected           

  Trade and settlement   pending →          trade creates pending; first
                         processing →       confirmation moves to
                         settled;           processing; payment AND release
                         processing →       confirmed → settled; T+5 passes
                         failed / disputed  → failed; either party raises →
                                            disputed

  Trading session        closed → open →    admin opens and closes; admin or
                         halted → open →    kill switch halts; admin resumes
                         closed             
  --------------------------------------------------------------------------

## Business rules and validations

Enforced on the server, each with a unit test.

1.  Only approved participants can act; suspended participants can only
    view.

2.  Only licensed warehouses can take intake or issue receipts.

3.  A lot is eligible to list only if every certification its contract
    requires is approved and unexpired.

4.  A listing must reference an approved, current contract version and
    must not exceed available quantity.

5.  One receipt backs at most one open listing or pledge at a time.

6.  An order is accepted only if the session is open, the participant is
    approved and within limits, the seller holds an encumberable
    receipt, and the buyer\'s simulated balance covers price × quantity
    plus fees.

7.  A participant\'s buy order cannot match its own sell order
    (self-trade); the attempt raises an alert.

8.  Price must be a multiple of the contract\'s minimum price step.

9.  Settlement completes only when payment and warehouse release are
    both confirmed, within T+5 working days (Kenyan public holidays in
    configuration).

10. Approved contract specifications are never edited in place; changes
    create a new version.

11. Fees and levies come from configuration, never from code.

12. Every state change writes an append-only audit event.

13. A halt or kill switch refuses all new orders immediately; open
    orders stay in the book until cancelled or the session resumes.

## Data model

  -------------------------------------------------------------------------------
  Entity                  Key fields                       Relationships
  ----------------------- -------------------------------- ----------------------
  Organization            id, name, reg_no, type, address, has many Users and
                          verification_status              Participants

  User                    id, name, organization_id, role  belongs to
                                                           Organization

  Participant /           id, organization_id, role,       one Organization, one
  ParticipantRole         permissions, status, limits      or more roles

  Warehouse /             id, operator_id, location,       operated by a
  WarehouseApproval       capacity_bags, license_status,   Participant
                          license_expiry                   

  Commodity               id, name, unit                   has many
                                                           ProductCategories

  ProductCategory         id, commodity_id, name (Arabica, has many
                          Robusta), grades\[\]             QualityParameters;
                                                           supports many
                                                           CertificationSchemes

  QualityParameter        id, category_id, name, type,     belongs to
                          unit, min, max                   ProductCategory

  CertificationScheme /   id, name, body,                  applies to many
  CertificationTemplate   mandatory_fields\[\],            ProductCategories
                          optional_fields\[\],             
                          validity_days, version           

  CertificationRecord     id, lot_id, scheme_id,           belongs to
                          inspector, results{},            CommodityLot
                          evidence_refs\[\], status,       
                          issued_at, expires_at            

  CommodityLot            id (KD-xxxx), depositor_id,      stored in a Warehouse
                          category_id, grade, bags, kg,    
                          region, factory, cup_score,      
                          notes                            

  InventoryRecord         id, lot_id, warehouse_id,        movement history per
                          location, quantity, state        lot

  WarehouseReceipt        id, ref, inventory_id,           references one
                          holder_id, status, registry_ref  InventoryRecord
                          (simulated)                      

  ContractSpecification / id, contract_id, version, fields references
  ContractVersion         per M5, status, effective_from   CertificationSchemes
                                                           and QualityParameters

  Listing                 id, lot_id, receipt_id,          one lot, one receipt,
                          contract_version_id, quantity,   one contract version
                          reserve_price, valid_until,      
                          status                           

  Order                   id, participant_id, listing_id   may produce one or
                          or contract_version_id, side,    more Trades
                          price, quantity, filled, status, 
                          broker_id                        

  Trade                   id, ref, buy_order_id,           creates one
                          sell_order_id, price, quantity,  ClearingRecord
                          fees{}, executed_at              

  ClearingRecord /        id, trade_id, payment_status,    belong to Trade
  SettlementRecord /      delivery_status, deadline,       
  DeliveryRecord          settled_at, bank_ref,            
                          release_ref                      

  TradingLimit            id, participant_id or            set by compliance
                          commodity_id, type, value        

  SurveillanceAlert       id, rule, participant_id,        raised by rules
                          order_id, severity, status,      
                          outcome                          

  TradingSession          id, contract_version_id, mode    groups Orders
                          (continuous or call), status,    
                          opened_at, closed_at             

  AuditEvent              id, actor_id, role, action,      append-only
                          entity, entity_id, before{},     
                          after{}, at                      

  SandboxConfig           caps and switches per Sandbox    single record
                          controls                         
  -------------------------------------------------------------------------------

## Seed data

All organizations and people are invented. Every figure is illustrative;
prices sit inside ranges reported for recent Nairobi auctions so they
look right to a coffee person. Ship seed data as one file the reset
button reloads.

**Grades (Kenyan Arabica):** AA (screen 18 and above), AB (screens
15--16), PB (peaberry), C, E, TT (light beans removed by air). Grade is
bean size, not cup quality, so each lot also has a cup score and tasting
notes.

**Units and currency:** prices in US\$ per 50 kg bag, as the NCE quotes
them; cooperative payouts in KES at a configured rate (seed: 1 US\$ =
KES 129, illustrative).

**Certification schemes:**

  -----------------------------------------------------------------------
  Scheme                Mandatory fields                   Validity
  --------------------- ---------------------------------- --------------
  KDCM quality          Moisture %, screen size, defect    90 days
  inspection            count, cup score, liquorer name    

  Rainforest Alliance   Certificate number, certificate    From
                        holder, expiry date                certificate

  Fairtrade             Fairtrade ID, producer             From
                        organization, expiry date          certificate

  Organic               Certifying body, transaction       From
                        certificate number, expiry date    certificate
  -----------------------------------------------------------------------

Every coffee contract requires the KDCM quality inspection; other
schemes are optional, per contract.

**Lots:**

  ------------------------------------------------------------------------------------------------------------
  Lot       Depositor     Region      Category,   Bags   Certifications   Cup     Reserve      Starting state
                                      grade       (50                     score   (US\$/bag)   
                                                  kg)                                          
  --------- ------------- ----------- ----------- ------ ---------------- ------- ------------ ---------------
  KD-0412   Nyeri         Nyeri       Arabica AA  40     Rainforest       87      320          Delivered, not
  (hero)    Highlands                                    Alliance                              yet received
            Coffee                                                                             
            Cooperative                                                                        

  KD-0413   Nyeri         Nyeri       Arabica AB  64     Rainforest       85      290          Listed
            Highlands                                    Alliance                              
            Coffee                                                                             
            Cooperative                                                                        

  KD-0418   Kiriti        Kirinyaga   Arabica PB  18     None             86      300          Listed
            Farmers\'                                                                          
            Cooperative                                                                        

  KD-0421   Ngare         Meru        Arabica AB  52     Fairtrade        84      280          Traded last
            Farmers\'                                                                          week
            Cooperative                                                                        

  KD-0427   Tumaini       Kiambu      Arabica C   30     Organic          82      250          Certification
            Estate                                                                             expired

  KD-0430   Lake Basin    Western     Robusta     25     None             n/a     140          In
            Growers                                                                            certification
  ------------------------------------------------------------------------------------------------------------

**Participants:** the nine roles in Roles and permissions, plus Mombasa
Green Coffee Traders as a second buyer. Simulated buyer balances: East
Africa Specialty Buyers US\$60,000; Mombasa Green Coffee Traders
US\$40,000.

**Fees (configuration, illustrative):** broker 1%, exchange 0.3%,
settlement provider 0.3% of trade value; investor compensation levy
\[rate to confirm with Robert\].

**History:** about 20 past trades over four weeks so market data and
charts are not empty, and one seeded self-trade attempt for the
surveillance demo.

## Regulatory traceability

The Capital Markets (Commodity Markets) Regulations, 2020 read almost
like a feature list. This table shows where each requirement appears in
the demo, so the presenter can point to it.

  --------------------------------------------------------------------------
  Source      Requirement                          Where in the demo
  ----------- ------------------------------------ -------------------------
  Reg.        Trading linked to the warehouse      M4: licensed-only intake;
  34(2)(c),   receipt central registry; licensed   receipts through the
  9(3)(f), 39 warehouses only                      registry adapter

  Reg. 36     CMA approves each spot contract      M5: submitted → approved
              specification before listing         (simulated); listings
                                                   need an approved version

  Reg.        Screen-based trading with direct     M7: order book and buyer
  34(2)(b)    client access over the internet      screens

  Reg. 2, 38  Delivery versus payment within 5     M8: both confirmations
              working days, through the clearing   required; T+5 deadline
              house                                

  Reg. 45     Client funds kept separate,          M8: segregated accounts
              reconciled daily, no cash            and daily reconciliation
                                                   (Should)

  Reg. 43, 44 Terms and a risk disclosure before a M7: broker
              client\'s first trade                risk-disclosure
                                                   acknowledgment (Should)

  Reg. 37,    Position and trading limits;         M9: limits, self-trade
  62--67      manipulation, wash trades, insider   alert, halt
              trading are offenses                 

  Reg. 5(l),  Record and publish trading details,  M10: public market data
  9(1)(b)     including volumes                    

  Reg. 52--54 Keep records of every transaction;   M9: append-only audit
              give the CMA information on request  log; M10 reports

  Reg. 69     Investor compensation levy on each   M7: contract note fee
              contract                             lines

  Sandbox     Tests run within set limits, with    Sandbox controls
  note, paras safeguards                           
  4, 13, 24                                        

  Coffee Act  Auction, direct sales and            M7 call-auction mode; M11
  2026        international channels; direct sales direct-sale mode (Could)
              benchmarked through an exchange      
  --------------------------------------------------------------------------

## Sandbox controls

An admin panel showing how a restricted CMA sandbox test could run. All
limits are illustrative; real limits are set with the regulator and
legal advisers.

-   **S** Maximum transaction value per participant (seed: US\$25,000).

-   **S** Aggregate volume cap for the test (seed: US\$250,000).

-   **S** Maximum active participants (seed: 20) and active listings
    (seed: 30).

-   **S** Which commodities and contracts are open for trading.

-   **M** Trading start and stop; emergency kill switch.

-   **M** \"Test environment\" label on every transaction and report.

-   **M** Audit records and a test report export (CSV).

## Integration adapters

Each external system sits behind a typed interface with a mock
implementation. A real integration later replaces the mock without
changing the domain layer. Each mock has a short delay and returns
realistic references so the demo feels real, and every screen it drives
shows a \"Simulated\" badge.

  ----------------------------------------------------------------------------
  Adapter                     Mock behavior in the demo  Real system later
  --------------------------- -------------------------- ---------------------
  ReceiptRegistryAdapter      Issues and transfers       Electronic central
                              receipt references (format registry under the
                              WR-KE-2026-xxxxxx)         Warehouse Receipt
                                                         System Act, 2019

  WarehouseSystemAdapter      Accepts intake and release Warehouse management
                              instructions               systems

  CertificationAdapter        Returns certificate        Certification bodies
                              validity for a scheme and  and lab systems
                              certificate number         

  SettlementBankAdapter       Holds simulated balances;  Settlement banks and
                              confirms payments; runs    payment rails
                              reconciliation             

  IdentityAdapter             Returns KYC pass, fail or  Identity and
                              refer                      company-registry
                                                         checks

  RegulatorReportingAdapter   Simulates contract         CMA submissions and
                              approval; writes report    reporting
                              files                      

  LedgerAdapter (Could)       Records token mint and     A permitted ledger,
                              transfer events in memory  only if the sandbox
                                                         route is chosen
  ----------------------------------------------------------------------------

## Technical approach and non-functional requirements

**Recommended stack** (Gavin may substitute equivalents; record the
choice in DECISIONS.md):

-   TypeScript throughout; Next.js web app with server-side API routes.

-   A pure domain layer (state machines, rules, matching engine, fee
    calculation) with no UI or database code, covered by unit tests.

-   SQLite through an ORM, a seed script, and a one-click reset that
    restores the seed state in under 5 seconds.

-   Adapters as interfaces with mock implementations, chosen by
    configuration.

-   Tailwind or similar for a clean, neutral interface. KDCM has no
    brand yet, so do not apply UTribe branding to KDCM screens; a small
    \"Concept demonstrator by UTribe\" line in the footer is enough.

**Non-functional requirements:**

  -----------------------------------------------------------------------
  Area                 Requirement
  -------------------- --------------------------------------------------
  Access               Demo user picker instead of passwords; role and
                       permission checks on the server for every action

  Validation           All critical rules enforced on the server; the
                       client only mirrors them

  Audit                Append-only audit log; no update or delete path
                       for audit events

  Configuration        Grades, schemes, contracts, fees, limits and
                       sandbox caps in data, not code

  Separation           UI, domain logic and adapters in separate folders
                       with clear interfaces

  Security hygiene     No secrets or privileged keys in the client; no
                       real personal data

  Performance          Each screen loads in under 2 seconds on a laptop;
                       matching responds instantly

  Display              Designed for a 1280 × 720 projector and laptop;
                       usable on a tablet; phone not required

  Resilience           Runs fully offline on the presenter\'s laptop; a
                       hosted copy is optional

  Errors               Every refused action shows a plain reason, such as
                       \"Certification expired on Nov 30\"

  Labels               Persistent demo banner; \"Simulated\" badges on
                       adapter-driven elements

  Tests                Unit tests for every business rule and state
                       machine; one end-to-end test that runs the
                       hero-lot story
  -----------------------------------------------------------------------

## Run of show

About 12 minutes, one lot, every role. Clara drives; Gavin takes
technical questions.

1.  **0:00 Why KDCM (30 seconds).** One sentence each: price
    transparency, faster grower payment, finance against stored coffee.

2.  **0:30 Administrator.** Approve Nyeri Highlands Coffee Cooperative.
    Show the commodity configuration: coffee, Arabica and Robusta,
    Kenyan grades as data.

3.  **1:30 Warehouse operator.** Receive KD-0412: 40 bags of AA, weight,
    moisture, location. Send it for certification.

4.  **2:30 Certification officer.** Pick the KDCM quality inspection and
    Rainforest Alliance; record the results; approve. Then add a new
    scheme on screen to show no code is needed. This answers Kefa\'s
    point.

5.  **4:00 Warehouse operator.** Issue the warehouse receipt, marked
    simulated registry.

6.  **4:30 Administrator.** Show the coffee contract specification, its
    version and its \"approved\" status.

7.  **5:00 Cooperative.** List KD-0412 with a reserve of US\$320 per
    bag.

8.  **5:30 Buyers.** East Africa Specialty Buyers and Mombasa Green
    Coffee Traders bid; pre-trade checks pass; the trade executes. Show
    one refused order and its reason.

9.  **7:00 Clearing and settlement.** Obligations appear; the bank
    confirms payment; the warehouse releases; the trade settles inside
    T+5; the cooperative sees its KES payout.

10. **8:30 Compliance.** The self-trade alert; set a limit and watch an
    order over it fail; halt and resume trading.

11. **9:30 Market data and traceability.** The trade appears in public
    prices; open KD-0412\'s traceability page.

12. **10:30 Sandbox controls.** Show the test caps and the kill switch.
    If approved, switch on the innovation layer.

13. **11:00 Close.** What is real logic, what is simulated, and the
    questions we need answered.

**Backup:** a screen recording of the full run; reset to the start
between rehearsals.

## Build plan and definition of done

Build the hero-lot story end to end first, then widen each screen.

  -----------------------------------------------------------------------
  Day        Goal                                  Owner
  ---------- ------------------------------------- ----------------------
  Fri, Dec 4 PRD final; repository and stack; seed Clara, Gavin
             data; domain layer with state         
             machines; role picker                 

  Sat, Dec 5 M1--M8 Must items working for the     Gavin
             hero lot, end to end; rule unit tests 

  Sun, Dec 6 M9, M10, M11 traceability and Should  Gavin, Clara
             items; reset; labels; end-to-end      
             test; record the backup video.        
             Feature freeze at 18:00 EAT           

  Mon, Dec 7 Dry run at the War Room review; fix   War Room
             only what breaks the story            

  Tue, Dec 8 Present to Kefa and the partners      Clara presents; Gavin
                                                   supports
  -----------------------------------------------------------------------

**Definition of done:**

-   [ ] Every Must acceptance check passes.

-   [ ] The end-to-end test runs the hero-lot story from reset to
    settled.

-   [ ] The run of show completes twice in a row without a reset in
    between steps.

-   [ ] Every simulated element carries its badge; the demo banner shows
    on every screen.

-   [ ] The app runs offline on the presenter\'s laptop.

-   [ ] The backup recording exists.

-   [ ] DECISIONS.md lists every choice the PRD left open.

## Questions for partner validation

Use the demo to get answers to these. Each one changes configuration,
not code, which is the point to make in the room.

**Product and quality**

-   Which coffee categories and grades launch first?

-   Which certification schemes and inspection bodies are recognized,
    and who may certify each product?

-   What are the official quality parameters and thresholds?

**Warehousing and receipts**

-   Which warehouses are licensed and eligible?

-   What is the process for joining the electronic central warehouse
    receipt registry?

**Market design**

-   Which contracts and delivery centers are planned?

-   Who may trade directly, and who must trade through a broker?

-   Continuous order book, call auction like the NCE, or both?

-   Which institution will clear and settle, and what are the settlement
    and delivery rules?

**Venture and regulation**

-   Which entity will operate the exchange and apply to the CMA? Is KDCM
    the name?

-   What must a first sandbox test include, and what waits for full
    authorization?

-   Is tokenization of receipts of interest, now or later?

## Risks

  -----------------------------------------------------------------------
  Risk                              Response
  --------------------------------- -------------------------------------
  Too much to build in three days   Must items only until Saturday night;
                                    cut Could, then Should; never cut the
                                    end-to-end story

  The demo looks finished and sets  Demo banner, \"Simulated\" badges,
  the wrong expectations            and saying so in the opening and
                                    close

  Kefa\'s specifications arrive     Seed realistic Kenyan grades and
  late or not at all                schemes; his data drops in as
                                    configuration later

  Tokenization worries a partner or Off by default; shown only if
  a regulator                       Chimezie agrees, and framed as an
                                    option for the sandbox route

  Live failure in the room          Offline build, one-click reset,
                                    backup recording

  A coding agent hard-codes coffee  Product principle,
  rules into screens                configuration-first acceptance
                                    checks, and code review against the
                                    business rules list
  -----------------------------------------------------------------------

## Appendix: lessons from other exchanges

Africa\'s working exchanges share one pattern: the warehouse receipt is
the core of the system, and trading sits on top of it.

  ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
  Exchange                                                                                                                                        What it does well                                                      What the demo borrows
  ----------------------------------------------------------------------------------------------------------------------------------------------- ---------------------------------------------------------------------- ----------------------
  [Ethiopia Commodity                                                                                                                             One system for warehousing, grading, trading, clearing and market      Pre-trade checks on
  Exchange](https://documents1.worldbank.org/curated/en/314711500630465638/pdf/115706-BRI-EMCompass-Note-37-Ethiopia-Exchange-April-PUBLIC.pdf)   data; the back office checks funds and stock before a trade stands     both sides; sessions
                                                                                                                                                  ([commodity.com](https://commodity.com/trading/exchanges/ethiopia/))   per contract

  [AFEX, Nigeria](https://www.gtreview.com/news/africa/nigerias-afex-to-roll-out-blockchain-solution-for-warehouse-receipts/)                     Electronic receipts used as loan collateral, recorded on a blockchain  The \"pledged\"
                                                                                                                                                  so lenders can see if a receipt is already financed                    inventory state; the
                                                                                                                                                  ([BusinessDay](https://businessday.ng/?p=462132))                      optional token view

  [ACE, Malawi](https://ruforum.org/node/33303)                                                                                                   Offers and bids open from smallholders to institutions; prices by      Simple cooperative
                                                                                                                                                  internet and mobile                                                    screen; SMS-style
                                                                                                                                                                                                                         alert (Could)

  [Nairobi Coffee Exchange](https://empreuscoffee.odoo.com/valuechain)                                                                            Weekly auction from a catalogue; every lot cupped and graded; growers  Call-auction mode; cup
                                                                                                                                                  paid through the Direct Settlement System                              scores; direct payout
  ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

**Not to copy:** Ethiopia\'s exchange pooled coffee into standard lots
without keeping origin, which removed the reward for quality
([ProQuest](https://www.proquest.com/docview/2779495669)). KDCM keeps
every lot traceable to its cooperative and factory.

## Sources

-   Capital Markets (Commodity Markets) Regulations, 2020, Legal Notice
    41, shared by Kefa

-   CMA Regulatory Sandbox Policy Guidance Note, March 2019, shared by
    Kefa

-   Kefa (Michael Gitau), reply email, December 3, 2026

-   Clara Situma, KDCM concept demonstrator PRD v0.1, December 4, 2026

-   [KDCM opportunity and commercial
    brief](https://claude.ai/artifact/UKBH13oyDoGRtZqyYAfs2u)

-   [World Bank EMCompass Note 37: Ethiopia Commodity
    Exchange](https://documents1.worldbank.org/curated/en/314711500630465638/pdf/115706-BRI-EMCompass-Note-37-Ethiopia-Exchange-April-PUBLIC.pdf)

-   [commodity.com: Ethiopia Commodity
    Exchange](https://commodity.com/trading/exchanges/ethiopia/)

-   [GTR: AFEX blockchain solution for warehouse
    receipts](https://www.gtreview.com/news/africa/nigerias-afex-to-roll-out-blockchain-solution-for-warehouse-receipts/)

-   [BusinessDay: AFEX Warehouse Receipt
    Check](https://businessday.ng/?p=462132)

-   [RUFORUM: ACE Malawi](https://ruforum.org/node/33303)

-   [Empreus Coffee: Kenya coffee value chain and NCE
    auction](https://empreuscoffee.odoo.com/valuechain)

-   [Onyx Coffee Lab: Kenya
    grades](https://onyxcoffeelab.com/products/kenya-gakui-aa)

-   [ProQuest: ECX coffee
    pooling](https://www.proquest.com/docview/2779495669)
