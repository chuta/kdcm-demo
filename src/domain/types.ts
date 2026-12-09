// Domain types. Pure data: no UI, database or adapter code lives in src/domain.

export type ISODate = string; // ISO 8601 timestamp, UTC

// ---------- Roles and participants ----------

export const ROLES = [
  "cooperative",
  "warehouse",
  "certifier",
  "buyer",
  "broker",
  "bank",
  "admin",
  "compliance",
  "lender",
  "public",
] as const;
export type Role = (typeof ROLES)[number];

export type ParticipantStatus = "pending" | "approved" | "rejected" | "suspended";
export type KycResult = "pass" | "fail" | "refer";

export interface Participant {
  id: string;
  name: string;
  regNo: string;
  role: Role;
  address: string;
  contactName: string;
  contactEmail: string;
  region?: string;
  status: ParticipantStatus;
  statusReason?: string;
  kyc?: { result: KycResult; ref: string; checkedAt: ISODate };
  /** D51: notification preferences. `off` lists "event:channel" pairs the member switched off. */
  notificationPrefs?: { lang?: "en" | "sw"; off?: string[]; digest?: boolean };
  /** D53: a financing member's licence and its own loan-to-value limit (within the exchange maximum). */
  lender?: { licenseRef: string; regulator: string; maxLtvPct: number; consentRequired: true };
}

export interface User {
  id: string;
  name: string;
  participantId: string;
  role: Role;
}

/** Who is acting. Supplied by the server from the demo user picker. */
export interface Actor {
  userId: string;
  participantId: string;
  role: Role;
}

// ---------- Catalogue and configuration ----------

export interface Commodity {
  id: string;
  name: string;
  unit: string; // trading unit, e.g. "50 kg bag"
  code?: string; // short code, e.g. COF
  kgPerUnit?: number;
}

export interface Grade {
  code: string;
  description: string;
}

export interface ProductCategory {
  id: string;
  commodityId: string;
  name: string;
  code?: string; // first part of contract symbols, e.g. ARA
  grades: Grade[];
  version: number;
}

export interface QualityParameter {
  id: string;
  categoryIds: string[];
  key: string; // e.g. "moisture_pct"
  name: string;
  type: "number" | "text";
  unit?: string;
  min?: number;
  max?: number;
}

export type FieldType = "number" | "text" | "date";

export interface SchemeField {
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  /** Optional link to a quality parameter whose range validates this field. */
  qualityParameterKey?: string;
}

export interface CertificationScheme {
  id: string;
  name: string;
  body: string;
  appliesToCategoryIds: string[];
  fields: SchemeField[];
  /** Fixed validity in days; null means the expiry comes from the certificate's `expiry_date` field. */
  validityDays: number | null;
  version: number;
  active: boolean;
}

export type CertificationStatus = "pending" | "approved" | "rejected" | "info_requested" | "expired";

export interface Evidence {
  name: string;
  ref: string; // document or image reference
  kind: "document" | "image";
}

export interface StatusHistoryEntry<S extends string = string> {
  status: S;
  at: ISODate;
  by: string; // user id
  note?: string;
}

export interface CertificationRecord {
  id: string;
  lotId: string;
  schemeId: string;
  schemeVersion: number;
  status: CertificationStatus;
  results: Record<string, string | number>;
  inspector: string;
  evidence: Evidence[];
  issuedAt?: ISODate;
  expiresAt?: ISODate;
  history: StatusHistoryEntry<CertificationStatus>[];
}

// ---------- Lots, warehouses, inventory, receipts ----------

export interface CommodityLot {
  id: string; // KD-xxxx
  depositorId: string;
  categoryId: string;
  grade: string;
  bags: number; // declared on delivery note
  region: string;
  factory: string;
  cupScore?: number;
  tastingNotes?: string;
  deliveredAt: ISODate;
  warehouseId: string; // where it was delivered
}

export interface Warehouse {
  id: string;
  operatorId: string;
  name: string;
  location: string;
  capacityBags: number;
  licenseStatus: "licensed" | "suspended" | "unlicensed";
  licenseExpiry: ISODate;
  centreCode: string; // delivery centre code used in contract symbols, e.g. NBO
}

export type InventoryState =
  | "received"
  | "in_certification"
  | "available"
  | "reserved"
  | "pledged"
  | "traded"
  | "released"
  | "rejected";

export interface Movement {
  at: ISODate;
  type: string;
  note: string;
  by: string;
}

export interface InventoryRecord {
  id: string;
  lotId: string;
  warehouseId: string;
  ownerId: string;
  location: string;
  bags: number;
  netKg: number;
  moisturePct: number;
  grade: string;
  state: InventoryState;
  parentId?: string; // set when split off by a partial trade
  tradeId?: string;
  movements: Movement[];
}

export type ReceiptStatus = "issued" | "pledged" | "encumbered" | "transferred" | "cancelled";

export interface WarehouseReceipt {
  id: string;
  ref: string; // WR-KE-2026-xxxxxx
  registryRef: string;
  inventoryId: string;
  lotId: string;
  holderId: string;
  bags: number;
  status: ReceiptStatus;
  encumbrance: { type: "listing" | "pledge"; id: string } | null;
  /** D53: the active pledge (lien). Stays set while a consented listing or sale is under way. */
  pledgeId?: string;
  parentReceiptId?: string;
  history: StatusHistoryEntry<ReceiptStatus>[];
}

// ---------- Contracts ----------

export type ContractStatus = "draft" | "submitted" | "approved" | "superseded";
export type MatchingMode = "call" | "continuous";

export interface ContractSpec {
  id: string; // unique per version
  contractId: string; // e.g. KDCM-COF-ARA-SPOT
  version: number;
  name: string;
  status: ContractStatus;
  commodityId: string;
  categoryId: string;
  permittedGrades: string[];
  qualityCriteria: string; // free-text summary shown on screen
  requiredSchemeIds: string[];
  optionalSchemeIds: string[];
  minBags: number;
  maxBags: number;
  lotUnit: string;
  currency: "USD";
  priceUnit: string;
  priceStep: number;
  /** Daily price limit: bids must be within this fraction of the reference price (0 = no limit). */
  priceLimitPct: number;
  /** D50: reference for the price band when a grade has no trade before today (US$; optional). */
  referencePrice?: number;
  /** D50: minutes after a call auction in which a seller may accept a best bid below the reserve (0 or unset = off). */
  sellerDecisionMins?: number;
  deliveryCenters: string[];
  deliveryTerms: string;
  deliveryPeriodDays: number;
  settlementType: "DvP";
  settlementDays: number;
  matchingMode: MatchingMode;
  effectiveFrom?: ISODate;
  approvedAt?: ISODate;
  regulatorRef?: string;
  changeNote?: string;
  history: StatusHistoryEntry<ContractStatus>[];
}

// ---------- Listings, sessions, orders, trades ----------

export type ListingStatus = "draft" | "pending_approval" | "published" | "filled" | "withdrawn" | "expired";

export interface Listing {
  id: string;
  ref: string; // LS-2026-xxxxxx
  lotId: string;
  receiptId: string;
  inventoryId: string;
  contractSpecId: string;
  contractId: string;
  sellerId: string;
  bags: number;
  remainingBags: number;
  reservePrice: number;
  validUntil: ISODate;
  status: ListingStatus;
  statusReason?: string;
  history: StatusHistoryEntry<ListingStatus>[];
}

/**
 * D50: the outcome of one listing in one sale. The reserve and the best bid are restricted:
 * only the seller, the seller's agent and the exchange may see them.
 */
export interface SaleResult {
  id: string;
  sessionId: string;
  sessionName: string;
  listingId: string;
  lotId: string;
  sellerId: string;
  contractId: string;
  outcome: "sold" | "not_sold" | "awaiting_seller";
  bagsOffered: number;
  bagsSold: number;
  clearingPrice?: number; // public once sold
  bestBid?: number; // restricted
  reserve: number; // restricted
  bids: number;
  decisionUntil?: ISODate;
  decision?: "accepted" | "declined" | "lapsed";
  decidedAt?: ISODate;
  at: ISODate;
}

export type SessionStatus = "closed" | "open" | "halted";

export interface TradingSession {
  id: string;
  name: string; // "Sale 49"
  contractId: string;
  mode: MatchingMode;
  status: SessionStatus;
  openedAt?: ISODate;
  closedAt?: ISODate;
}

export type OrderStatus = "open" | "partially_filled" | "filled" | "cancelled" | "rejected" | "expired";

export interface Order {
  id: string;
  ref: string;
  participantId: string; // the client on whose account the order trades
  brokerId?: string;
  placedBy: string; // user id
  listingId: string;
  sessionId?: string;
  side: "buy" | "sell";
  price: number;
  bags: number;
  filledBags: number;
  status: OrderStatus;
  rejectReason?: string;
  rejectCode?: string;
  holdId?: string;
  placedAt: ISODate;
  seq: number; // time priority tiebreaker
}

export interface FeeLine {
  code: string;
  label: string;
  rate: number;
  amount: number;
  payer: "buyer" | "seller";
  toConfirm?: boolean;
}

export interface Trade {
  id: string;
  ref: string; // TR-2026-xxxxxx
  listingId: string;
  lotId: string;
  contractSpecId: string;
  buyOrderId: string;
  sellOrderId?: string;
  buyerId: string;
  sellerId: string;
  brokerId?: string;
  grade: string;
  price: number;
  bags: number;
  value: number;
  fees: FeeLine[];
  buyerTotal: number;
  sellerNet: number;
  executedAt: ISODate;
  inventoryId: string;
  sandbox: boolean; // true for trades inside the sandbox test window
}

export type SettlementStatus = "pending" | "processing" | "settled" | "failed" | "disputed";

export interface Settlement {
  id: string;
  tradeId: string;
  status: SettlementStatus;
  paymentStatus: "pending" | "confirmed";
  deliveryStatus: "pending" | "confirmed";
  deadline: ISODate;
  bankRef?: string;
  releaseRef?: string;
  settledAt?: ISODate;
  payoutUsd: number;
  payoutKes: number;
  /** D53: paid to the seller's lender first from the proceeds of pledged coffee. */
  lender?: { id: string; pledgeRef: string; paidUsd: number };
  fxRate: number;
  disputeNote?: string;
  history: StatusHistoryEntry<SettlementStatus>[];
}

// ---------- Money ----------

/** A member's own bank account, registered at admission; withdrawals go only to these (D49). */
export interface BankAccountRef {
  id: string;
  bank: string;
  accountName: string;
  number: string; // masked, e.g. ····4417
  currency: "USD" | "KES";
}

export interface Account {
  id: string;
  participantId: string;
  currency: "USD";
  balance: number;
  held: number;
  segregated: boolean;
  bankAccounts?: BankAccountRef[];
}

/** An incoming transfer to the segregated client-funds account, matched by the member's reference (D49). */
export interface Deposit {
  id: string;
  ref: string; // DP-2026-000001
  accountId: string;
  participantId: string;
  amount: number;
  reference: string; // what the payer quoted: the member ID
  payer: string;
  status: "incoming" | "credited" | "returned";
  receivedAt: ISODate;
  creditedAt?: ISODate;
}

/** A withdrawal of available funds to a registered bank account, confirmed with a one-time code (D49). */
export interface Withdrawal {
  id: string;
  ref: string; // WD-2026-000001
  accountId: string;
  participantId: string;
  amount: number; // paid to the bank account
  fee: number;
  total: number; // amount + fee, taken from the balance
  bankAccountId: string;
  status: "awaiting_code" | "completed" | "cancelled";
  code: string; // simulated one-time code
  attempts: number;
  holdId: string;
  requestedBy: string;
  requestedAt: ISODate;
  completedAt?: ISODate;
  bankRef?: string;
  cancelReason?: string;
}

export interface AccountEntry {
  id: string;
  accountId: string;
  at: ISODate;
  amount: number; // + credit, - debit
  type: "opening" | "trade_debit" | "trade_credit" | "fee" | "deposit" | "withdrawal" | "adjustment";
  ref: string;
}

export interface FundsHold {
  id: string;
  accountId: string;
  orderId?: string; // hold for an open bid
  tradeId?: string; // hold for a trade awaiting payment
  withdrawalId?: string; // hold for a withdrawal awaiting its code
  amount: number;
  status: "active" | "released" | "captured";
}

// ---------- Risk and compliance ----------

export type LimitType = "max_order_value" | "position_bags";

export interface TradingLimit {
  id: string;
  participantId: string;
  type: LimitType;
  value: number;
  commodityId?: string;
}

export type AlertRule = "self_trade" | "price_deviation" | "limit_breach" | "settlement_failed" | "pledge_value";

export interface SurveillanceAlert {
  id: string;
  rule: AlertRule;
  participantId: string;
  orderId?: string;
  tradeId?: string;
  severity: "low" | "medium" | "high";
  status: "open" | "closed";
  detail: string;
  outcome?: string;
  raisedAt: ISODate;
}

export interface BrokerClient {
  id: string;
  brokerId: string;
  clientId: string;
  riskDisclosureAckAt?: ISODate;
}

// ---------- Configuration ----------

export interface FeeRule {
  code: string;
  label: string;
  rate: number; // fraction of trade value, e.g. 0.003
  payer: "buyer" | "seller" | "both";
  brokeredOnly?: boolean;
  toConfirm?: boolean;
}

export interface SandboxConfig {
  maxTransactionUsd: number;
  aggregateCapUsd: number;
  maxActiveParticipants: number;
  maxActiveListings: number;
  openContractIds: string[];
  testStart: ISODate; // trades on or after this count toward the aggregate cap
  killSwitch: boolean;
  innovationLayer: boolean;
}

export interface MarketConfig {
  clock: ISODate; // demo clock
  fxUsdKes: number;
  holidays: string[]; // YYYY-MM-DD, Kenyan calendar
  fees: FeeRule[];
  priceDeviationPct: number; // alert if a bid is this far from the last price
  withdrawalFeeUsd?: number; // flat fee per withdrawal (illustrative), D49
  sandbox: SandboxConfig;
  /** D51: changes to the notification event catalogue, by event code. Defaults live in notify.ts. */
  notificationEvents?: Record<string, Partial<NotificationEventSettings>>;
  /** D52: automatic daily reconciliation. */
  recon?: ReconConfig;
  /** D53: warehouse receipt financing. */
  financing?: FinancingConfig;
}

// ---------- Warehouse receipt financing (D53) ----------

export interface FinancingConfig {
  maxLtvPct: number; // the exchange maximum; each lender sets its own within it
  haircutPct: Record<string, number>; // valuation haircut by grade; "*" for any other grade
  alertLtvPct: number; // a pledge whose loan-to-value rises above this raises an alert
  cureDays: number; // working days to top up or repay after an alert
  maturityNoticeDays: number; // working days before maturity that borrower and lender are reminded
  totalCapUsd: number; // sandbox cap on total pledged (principal of active pledges)
  perBorrowerCapUsd: number; // sandbox cap per borrower
  /** Collateral reference prices the exchange publishes by grade (US$/bag); otherwise the last cleared price. */
  priceOverrides?: Record<string, number>;
}

export type PledgeStatus = "requested" | "declined" | "withdrawn" | "active" | "alert" | "released";

export interface Pledge {
  id: string;
  ref: string; // PL-2026-000001
  receiptId: string;
  lotId: string;
  grade: string;
  bags: number;
  borrowerId: string;
  lenderId: string;
  principal: number; // US$, decided by the lender; KDCM does not lend
  maturity: ISODate;
  consentRef: string; // the borrower's recorded consent to show this receipt to this lender
  consentAt: ISODate;
  termsRef?: string; // the lender's loan agreement reference
  valueAtApproval?: number; // collateral value after haircut
  ltvPct?: number; // principal / collateral value at approval
  amountDue: number; // as last reported by the lender (interest is the lender's)
  amountDueAt: ISODate;
  saleConsent?: { by: string; at: ISODate };
  paidToLender?: number; // paid from a sale, first
  cureBy?: ISODate; // set by a value alert
  maturityNoticeSent?: boolean;
  status: PledgeStatus;
  ending?: "repaid" | "sale";
  releasedAt?: ISODate;
  history: StatusHistoryEntry<PledgeStatus>[];
}

export interface PledgeValuation {
  id: string;
  pledgeId: string;
  valuedAt: ISODate;
  referencePrice: number;
  haircutPct: number;
  collateralValue: number;
  amountDue: number;
  ltvNowPct: number;
  alertRaised: boolean;
}

// ---------- Reconciliation (D52) ----------

export interface ReconConfig {
  cutOff: string; // "17:00" EAT, every working day
  toleranceUsd: number; // amounts within this match after the exact pass
  toleranceDays: number; // value dates within this many days
  alertUsd: number; // a break at or above this alerts finance and compliance
  alertAgeDays: number; // an open break older than this alerts them too
  bankOpening: number; // the client-funds account's balance when the statement feed started
  bankOpeningAt: ISODate;
  levyRemittedThrough: string; // YYYY-MM-DD: investor compensation levy paid over up to this date
}

/** One line of the settlement bank's statement for the segregated client-funds account (camt.053-like). */
export interface BankStatementLine {
  id: string;
  bankRef: string;
  valueDate: string; // YYYY-MM-DD
  at: ISODate;
  amount: number; // + credit to client funds, - debit
  currency: "USD";
  reference: string; // what the payer or the exchange quoted
  narrative: string;
  source: "deposit" | "withdrawal" | "fee_sweep" | "return" | "other";
  depositId?: string;
  raw: string;
  status: "unmatched" | "matched" | "exception" | "void";
  matchedTo?: string; // ledger entry reference
  matchNote?: string;
  runId?: string;
}

export type ReconCheck = "client_funds" | "cash" | "settlement" | "receipts" | "fees";

export interface ReconciliationRun {
  id: string;
  ref: string; // RC-2026-000001
  runDate: string; // the business day reconciled, YYYY-MM-DD
  at: ISODate;
  trigger: "scheduled" | "on_demand";
  startedBy: string; // user id or "system"
  linesConsidered: number;
  matched: number;
  matchedWithinTolerance: number;
  autoCredited: number;
  newExceptions: number;
  openExceptions: number;
  ledgerTotal: number;
  bankTotal: number;
  checks: { code: ReconCheck; label: string; ok: boolean; items: number; detail: string }[];
  status: "open" | "signed_off";
  signedOffBy?: string;
  signedOffAt?: ISODate;
}

export type ReconExceptionType =
  | "unmatched_credit" | "duplicate_line" | "amount_mismatch" | "missing_on_statement" | "fee_mismatch"
  | "balance_mismatch" | "hold_mismatch" | "release_missing" | "deadline_near" | "receipt_no_stock" | "stock_no_receipt" | "levy_unremitted";

export type ReconAction = "credit_member" | "return" | "void_line" | "adjust" | "explain";

export interface ReconciliationException {
  id: string;
  key: string; // type + reference, so a break seen again is not raised twice
  runId: string; // the run that raised it
  lastRunId: string;
  check: ReconCheck;
  type: ReconExceptionType;
  ref: string;
  accountId?: string;
  lineId?: string;
  amount: number;
  detail: string;
  raisedAt: ISODate;
  status: "open" | "proposed" | "resolved" | "cleared";
  proposal?: { action: ReconAction; accountId?: string; amount?: number; reason: string; by: string; at: ISODate };
  approvedBy?: string;
  approvedAt?: ISODate;
  resolution?: string;
  adjustingEntryId?: string;
  alerted?: boolean;
}

// ---------- Notifications (D51) ----------

export type Channel = "in_app" | "email" | "sms";

export interface NotificationEventSettings {
  channels: Channel[];
  recipients: string[]; // recipient rule keys, from the event's options
  mandatory: boolean;
}

/** One message to one member organization. Its deliveries are per channel. */
export interface Notification {
  id: string;
  participantId: string;
  event: string;
  title: string;
  body: string;
  link?: string;
  lang: "en" | "sw";
  at: ISODate;
  readAt?: ISODate;
  sourceAction: string;
  sourceId: string;
}

export interface Delivery {
  id: string;
  notificationId: string;
  participantId: string;
  event: string;
  channel: Channel;
  to: string;
  status: "delivered" | "failed" | "flagged";
  attempts: number;
  lastAttemptAt: ISODate;
  deliveredAt?: ISODate;
  error?: string;
}

// ---------- Audit ----------

export interface AuditEvent {
  seq: number;
  at: ISODate;
  actorId: string;
  role: Role | "system";
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
  note?: string;
}
