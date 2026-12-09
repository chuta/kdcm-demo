// Storage port. The domain reads and writes through this interface only.
// InMemoryStore is used by tests; the server provides a SQLite implementation.
import type {
  Account, AccountEntry, AuditEvent, BrokerClient, CertificationRecord, CertificationScheme, Commodity,
  CommodityLot, ContractSpec, Deposit, FundsHold, InventoryRecord, Listing, MarketConfig, Order, Participant,
  ProductCategory, QualityParameter, Settlement, SurveillanceAlert, Trade, TradingLimit, TradingSession,
  User, Warehouse, WarehouseReceipt, Withdrawal, SaleResult, Notification, Delivery, BankStatementLine, ReconciliationRun, ReconciliationException, Pledge, PledgeValuation,
} from "./types";

export interface Collections {
  participants: Participant;
  users: User;
  commodities: Commodity;
  categories: ProductCategory;
  qualityParameters: QualityParameter;
  schemes: CertificationScheme;
  certifications: CertificationRecord;
  lots: CommodityLot;
  warehouses: Warehouse;
  inventory: InventoryRecord;
  receipts: WarehouseReceipt;
  contracts: ContractSpec;
  listings: Listing;
  sessions: TradingSession;
  orders: Order;
  trades: Trade;
  settlements: Settlement;
  accounts: Account;
  accountEntries: AccountEntry;
  holds: FundsHold;
  limits: TradingLimit;
  alerts: SurveillanceAlert;
  brokerClients: BrokerClient;
  deposits: Deposit;
  withdrawals: Withdrawal;
  saleResults: SaleResult;
  notifications: Notification;
  deliveries: Delivery;
  statementLines: BankStatementLine;
  reconRuns: ReconciliationRun;
  reconExceptions: ReconciliationException;
  pledges: Pledge;
  pledgeValuations: PledgeValuation;
}
export type CollectionName = keyof Collections;
export const COLLECTION_NAMES: CollectionName[] = [
  "participants", "users", "commodities", "categories", "qualityParameters", "schemes", "certifications",
  "lots", "warehouses", "inventory", "receipts", "contracts", "listings", "sessions", "orders", "trades",
  "settlements", "accounts", "accountEntries", "holds", "limits", "alerts", "brokerClients", "deposits", "withdrawals", "saleResults", "notifications", "deliveries", "statementLines", "reconRuns", "reconExceptions", "pledges", "pledgeValuations",
];

export interface Store {
  get<C extends CollectionName>(c: C, id: string): Collections[C] | undefined;
  list<C extends CollectionName>(c: C): Collections[C][];
  put<C extends CollectionName>(c: C, obj: Collections[C]): void;
  getConfig(): MarketConfig;
  putConfig(cfg: MarketConfig): void;
  /** Append-only. There is deliberately no update or delete. */
  appendAudit(e: Omit<AuditEvent, "seq">): AuditEvent;
  listAudit(): AuditEvent[];
  nextSeq(name: string): number;
  /** Run fn atomically: if it throws, nothing it wrote is kept. */
  transaction<T>(fn: () => T): T;
}

export interface Snapshot {
  collections: { [C in CollectionName]: Collections[C][] };
  config: MarketConfig;
  audit: AuditEvent[];
  seqs: Record<string, number>;
}

const clone = <T>(v: T): T => (v === undefined ? v : structuredClone(v));

export class InMemoryStore implements Store {
  protected data: { [C in CollectionName]: Map<string, Collections[C]> };
  protected config: MarketConfig;
  protected audit: AuditEvent[];
  protected seqs: Record<string, number>;

  constructor(snapshot: Snapshot) {
    this.data = {} as never;
    for (const c of COLLECTION_NAMES) {
      (this.data as Record<string, Map<string, unknown>>)[c] = new Map(
        (snapshot.collections[c] ?? []).map((o) => [(o as { id: string }).id, clone(o)]),
      );
    }
    this.config = clone(snapshot.config);
    this.audit = clone(snapshot.audit ?? []);
    this.seqs = { ...(snapshot.seqs ?? {}) };
  }

  get<C extends CollectionName>(c: C, id: string) {
    return clone(this.data[c].get(id)) as Collections[C] | undefined;
  }
  list<C extends CollectionName>(c: C) {
    return [...this.data[c].values()].map(clone) as Collections[C][];
  }
  put<C extends CollectionName>(c: C, obj: Collections[C]) {
    (this.data[c] as Map<string, Collections[C]>).set((obj as { id: string }).id, clone(obj));
  }
  getConfig() {
    return clone(this.config);
  }
  putConfig(cfg: MarketConfig) {
    this.config = clone(cfg);
  }
  appendAudit(e: Omit<AuditEvent, "seq">) {
    const ev = { ...clone(e), seq: this.audit.length + 1 };
    this.audit.push(ev);
    return clone(ev);
  }
  listAudit() {
    return clone(this.audit);
  }
  nextSeq(name: string) {
    this.seqs[name] = (this.seqs[name] ?? 0) + 1;
    return this.seqs[name];
  }
  transaction<T>(fn: () => T): T {
    const saved = this.snapshot();
    try {
      return fn();
    } catch (err) {
      const restored = new InMemoryStore(saved);
      this.data = restored.data;
      this.config = restored.config;
      this.audit = restored.audit;
      this.seqs = restored.seqs;
      throw err;
    }
  }
  snapshot(): Snapshot {
    const collections = {} as Snapshot["collections"];
    for (const c of COLLECTION_NAMES) (collections as Record<string, unknown[]>)[c] = this.list(c);
    return { collections, config: this.getConfig(), audit: this.listAudit(), seqs: { ...this.seqs } };
  }
}
