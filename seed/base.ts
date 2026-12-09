// Static seed data. All organizations and people are invented; all figures are illustrative.
import { eatTime } from "../src/domain/clock";
import type { Snapshot } from "../src/domain/store";
import type {
  Account, BankAccountRef, BrokerClient, CertificationScheme, Commodity, ContractSpec, MarketConfig, Participant, ProductCategory,
  QualityParameter, User, Warehouse,
} from "../src/domain/types";

export const IDS = {
  nyeri: "org-nyeri",
  kiriti: "org-kiriti",
  ngare: "org-ngare",
  tumaini: "org-tumaini",
  lakeBasin: "org-lakebasin",
  karibu: "org-karibu",
  thika: "org-thika",
  kcqs: "org-kcqs",
  easb: "org-easb",
  mombasa: "org-mombasa",
  riftValley: "org-riftvalley",
  bank: "org-hsb",
  admin: "kdcm",
  compliance: "org-kdcm-compliance",
  sunrise: "org-sunrise",
  tana: "org-tana",
  kilele: "org-kilele",
  ziwa: "org-ziwa",
} as const;

export const USERS = {
  grace: "u-grace",
  peter: "u-peter",
  faith: "u-faith",
  david: "u-david",
  achieng: "u-achieng",
  samuel: "u-samuel",
  joseph: "u-joseph",
  joyce: "u-joyce",
  daniel: "u-daniel",
  amina: "u-amina",
  brian: "u-brian",
  esther: "u-esther",
  ops: "u-ops",
  fin: "u-fin",
  comp: "u-comp",
  sunrise: "u-sunrise",
  hassan: "u-hassan",
  wanjiru: "u-wanjiru",
  otieno: "u-otieno",
} as const;

const p = (id: string, name: string, role: Participant["role"], extra: Partial<Participant> = {}): Participant => ({
  id,
  name,
  role,
  regNo: "CPR/" + id.slice(4).toUpperCase() + "/2019",
  address: extra.region ? `${extra.region}, Kenya` : "Nairobi, Kenya",
  contactName: "",
  contactEmail: `${id.slice(4)}@example.org`,
  status: "approved",
  kyc: { result: "pass", ref: `KYC-${id.slice(4).toUpperCase()}`, checkedAt: "2026-08-03T06:00:00.000Z" },
  ...extra,
});

export const participants: Participant[] = [
  p(IDS.nyeri, "Nyeri Highlands Coffee Cooperative", "cooperative", { region: "Nyeri", status: "pending", contactName: "Grace W.", kyc: { result: "pass", ref: "KYC-NYERI-2611", checkedAt: "2026-12-04T07:00:00.000Z" } }),
  p(IDS.kiriti, "Kiriti Farmers' Cooperative", "cooperative", { region: "Kirinyaga", contactName: "Peter K." }),
  p(IDS.ngare, "Ngare Farmers' Cooperative", "cooperative", { region: "Meru", contactName: "Faith M." }),
  p(IDS.tumaini, "Tumaini Estate", "cooperative", { region: "Kiambu", contactName: "David N." }),
  p(IDS.lakeBasin, "Lake Basin Growers", "cooperative", { region: "Western", contactName: "Achieng O." }),
  p(IDS.karibu, "Karibu Warehousing and Dry Mill", "warehouse", { contactName: "Samuel O." }),
  p(IDS.thika, "Thika Bulk Stores", "warehouse", { region: "Kiambu", contactName: "Joseph G." }),
  p(IDS.kcqs, "Kenya Coffee Quality Services", "certifier", { contactName: "Joyce M." }),
  p(IDS.easb, "East Africa Specialty Buyers Ltd", "buyer", { contactName: "Daniel K." }),
  p(IDS.mombasa, "Mombasa Green Coffee Traders", "buyer", { region: "Mombasa", contactName: "Amina H." }),
  p(IDS.riftValley, "Rift Valley Commodity Brokers", "broker", { region: "Nakuru", contactName: "Brian T." }),
  p(IDS.bank, "Highlands Settlement Bank", "bank", { contactName: "Esther W." }),
  p(IDS.admin, "KDCM operations desk", "admin", { contactName: "Operations desk" }),
  p(IDS.compliance, "KDCM compliance", "compliance", { contactName: "Compliance officer" }),
  p(IDS.tana, "Tana Coffee Exporters Ltd", "buyer", { region: "Garissa", contactName: "Hassan A." }),
  // D53: financing members. Invented names; licences and limits are illustrative.
  p(IDS.kilele, "Kilele Agri Finance Ltd", "lender", { contactName: "Wanjiru N.", lender: { licenseRef: "CBK/MFB/2018/011", regulator: "Central Bank of Kenya", maxLtvPct: 60, consentRequired: true } }),
  p(IDS.ziwa, "Ziwa Microfinance Bank", "lender", { region: "Kisumu", contactName: "Otieno P.", lender: { licenseRef: "CBK/MFB/2020/019", regulator: "Central Bank of Kenya", maxLtvPct: 50, consentRequired: true } }),
  p(IDS.sunrise, "Sunrise Agro Traders", "buyer", { status: "pending", contactName: "Sunrise desk", kyc: { result: "refer", ref: "KYC-SUNRISE-2611", checkedAt: "2026-12-05T07:00:00.000Z" } }),
];

export const users: User[] = [
  { id: USERS.grace, name: "Grace W.", participantId: IDS.nyeri, role: "cooperative" },
  { id: USERS.peter, name: "Peter K.", participantId: IDS.kiriti, role: "cooperative" },
  { id: USERS.faith, name: "Faith M.", participantId: IDS.ngare, role: "cooperative" },
  { id: USERS.david, name: "David N.", participantId: IDS.tumaini, role: "cooperative" },
  { id: USERS.achieng, name: "Achieng O.", participantId: IDS.lakeBasin, role: "cooperative" },
  { id: USERS.samuel, name: "Samuel O.", participantId: IDS.karibu, role: "warehouse" },
  { id: USERS.joseph, name: "Joseph G.", participantId: IDS.thika, role: "warehouse" },
  { id: USERS.joyce, name: "Joyce M.", participantId: IDS.kcqs, role: "certifier" },
  { id: USERS.daniel, name: "Daniel K.", participantId: IDS.easb, role: "buyer" },
  { id: USERS.amina, name: "Amina H.", participantId: IDS.mombasa, role: "buyer" },
  { id: USERS.brian, name: "Brian T.", participantId: IDS.riftValley, role: "broker" },
  { id: USERS.esther, name: "Esther W.", participantId: IDS.bank, role: "bank" },
  { id: USERS.ops, name: "Operations desk", participantId: IDS.admin, role: "admin" },
  { id: USERS.comp, name: "Compliance officer", participantId: IDS.compliance, role: "compliance" },
  { id: USERS.fin, name: "Mercy A. (exchange finance)", participantId: IDS.admin, role: "admin" },
  { id: USERS.sunrise, name: "Sunrise desk", participantId: IDS.sunrise, role: "buyer" },
  { id: USERS.hassan, name: "Hassan A.", participantId: IDS.tana, role: "buyer" },
  { id: USERS.wanjiru, name: "Wanjiru N.", participantId: IDS.kilele, role: "lender" },
  { id: USERS.otieno, name: "Otieno P.", participantId: IDS.ziwa, role: "lender" },
];

export const commodities: Commodity[] = [{ id: "com-coffee", name: "Coffee", unit: "50 kg bag", code: "COF", kgPerUnit: 50 }];

export const categories: ProductCategory[] = [
  {
    id: "cat-arabica",
    commodityId: "com-coffee",
    name: "Arabica",
    code: "ARA",
    version: 1,
    grades: [
      { code: "AA", description: "Screen 18 and above" },
      { code: "AB", description: "Screens 15–16" },
      { code: "PB", description: "Peaberry" },
      { code: "C", description: "Smaller beans, below AB" },
      { code: "E", description: "Elephant beans" },
      { code: "TT", description: "Light beans removed by air" },
    ],
  },
  {
    id: "cat-robusta",
    commodityId: "com-coffee",
    name: "Robusta",
    code: "ROB",
    version: 1,
    // DECISIONS D6: illustrative placeholder grades.
    grades: [
      { code: "Screen 18", description: "Screen 18 (illustrative)" },
      { code: "Screen 15", description: "Screen 15 (illustrative)" },
      { code: "Screen 12", description: "Screen 12 (illustrative)" },
      { code: "FAQ", description: "Fair average quality (illustrative)" },
    ],
  },
];

const both = ["cat-arabica", "cat-robusta"];
export const qualityParameters: QualityParameter[] = [
  { id: "qp-moisture", categoryIds: both, key: "moisture_pct", name: "Moisture", type: "number", unit: "%", min: 9, max: 12.5 },
  { id: "qp-screen", categoryIds: both, key: "screen_size", name: "Screen size", type: "number", unit: "/64 in", min: 10, max: 20 },
  { id: "qp-defects", categoryIds: both, key: "defect_count", name: "Defects", type: "number", unit: "per 300 g", min: 0, max: 50 },
  { id: "qp-cup", categoryIds: both, key: "cup_score", name: "Cup score", type: "number", unit: "points", min: 60, max: 100 },
];

export const schemes: CertificationScheme[] = [
  {
    id: "sch-kdcm-quality",
    name: "KDCM quality inspection",
    body: "Kenya Coffee Quality Services",
    appliesToCategoryIds: both,
    validityDays: 90,
    version: 1,
    active: true,
    fields: [
      { key: "moisture_pct", label: "Moisture %", type: "number", required: true, qualityParameterKey: "moisture_pct" },
      { key: "screen_size", label: "Screen size", type: "number", required: true, qualityParameterKey: "screen_size" },
      { key: "defect_count", label: "Defect count (per 300 g)", type: "number", required: true, qualityParameterKey: "defect_count" },
      { key: "cup_score", label: "Cup score", type: "number", required: true, qualityParameterKey: "cup_score" },
      { key: "liquorer", label: "Liquorer name", type: "text", required: true },
      { key: "tasting_notes", label: "Tasting notes", type: "text", required: false },
    ],
  },
  {
    id: "sch-rainforest-alliance",
    name: "Rainforest Alliance",
    body: "Rainforest Alliance (simulated)",
    appliesToCategoryIds: both,
    validityDays: null,
    version: 1,
    active: true,
    fields: [
      { key: "certificate_number", label: "Certificate number", type: "text", required: true },
      { key: "certificate_holder", label: "Certificate holder", type: "text", required: true },
      { key: "expiry_date", label: "Expiry date", type: "date", required: true },
    ],
  },
  {
    id: "sch-fairtrade",
    name: "Fairtrade",
    body: "Fairtrade (simulated)",
    appliesToCategoryIds: both,
    validityDays: null,
    version: 1,
    active: true,
    fields: [
      { key: "fairtrade_id", label: "Fairtrade ID", type: "text", required: true },
      { key: "producer_organization", label: "Producer organization", type: "text", required: true },
      { key: "expiry_date", label: "Expiry date", type: "date", required: true },
    ],
  },
  {
    id: "sch-organic",
    name: "Organic",
    body: "Organic certifier (simulated)",
    appliesToCategoryIds: both,
    validityDays: null,
    version: 1,
    active: true,
    fields: [
      { key: "certifying_body", label: "Certifying body", type: "text", required: true },
      { key: "transaction_certificate_number", label: "Transaction certificate number", type: "text", required: true },
      { key: "expiry_date", label: "Expiry date", type: "date", required: true },
    ],
  },
];

export const warehouses: Warehouse[] = [
  { id: "wh-karibu", operatorId: IDS.karibu, name: "Karibu Warehousing and Dry Mill", location: "Nairobi", centreCode: "NBO", capacityBags: 5000, licenseStatus: "licensed", licenseExpiry: "2027-06-30T20:59:59.000Z" },
  { id: "wh-thika", operatorId: IDS.thika, name: "Thika Bulk Stores", location: "Thika", centreCode: "THK", capacityBags: 2000, licenseStatus: "suspended", licenseExpiry: "2027-03-31T20:59:59.000Z" },
];

const APPROVED_AT = eatTime("2026-08-03", "10:00:00");
const contractBase = {
  status: "approved" as const,
  commodityId: "com-coffee",
  version: 1,
  requiredSchemeIds: ["sch-kdcm-quality"],
  minBags: 10,
  maxBags: 500,
  lotUnit: "50 kg bag",
  currency: "USD" as const,
  priceUnit: "US$ per 50 kg bag",
  priceStep: 1,
  priceLimitPct: 0.1,
  deliveryCenters: ["Karibu Warehousing and Dry Mill, Nairobi"],
  deliveryTerms: "In-store at the delivery center; title transfers to the buyer on settlement",
  deliveryPeriodDays: 14,
  settlementType: "DvP" as const,
  settlementDays: 5,
  effectiveFrom: APPROVED_AT,
  approvedAt: APPROVED_AT,
  history: [
    { status: "draft" as const, at: eatTime("2026-07-20", "10:00:00"), by: USERS.ops, note: "Created" },
    { status: "submitted" as const, at: eatTime("2026-07-21", "10:00:00"), by: USERS.ops, note: "Submitted to CMA (simulated)" },
    { status: "approved" as const, at: APPROVED_AT, by: USERS.ops, note: "Approved by CMA (simulated)" },
  ],
};

export const contracts: ContractSpec[] = [
  {
    ...contractBase,
    id: "KDCM-COF-ARA-SPOT-v1",
    contractId: "KDCM-COF-ARA-SPOT",
    name: "Kenyan Arabica washed coffee, spot",
    categoryId: "cat-arabica",
    permittedGrades: ["AA", "AB", "PB", "C", "E", "TT"],
    qualityCriteria: "Washed Kenyan Arabica; moisture 9–12.5%; defects at most 50 per 300 g; cup score at least 60",
    optionalSchemeIds: ["sch-rainforest-alliance", "sch-fairtrade", "sch-organic"],
    matchingMode: "call",
    regulatorRef: "CMA-SBX-2026-0141",
  },
  {
    ...contractBase,
    id: "KDCM-COF-ROB-SPOT-v1",
    contractId: "KDCM-COF-ROB-SPOT",
    name: "Kenyan Robusta coffee, spot",
    categoryId: "cat-robusta",
    permittedGrades: ["Screen 18", "Screen 15", "Screen 12", "FAQ"],
    qualityCriteria: "Kenyan Robusta; moisture 9–12.5%; defects at most 50 per 300 g",
    optionalSchemeIds: [],
    matchingMode: "continuous",
    regulatorRef: "CMA-SBX-2026-0142",
  },
];

/** Members' own bank accounts, registered at admission. Illustrative; withdrawals go only to these (D49). */
const BANK_ACCOUNTS: Record<string, BankAccountRef[] | undefined> = {
  [IDS.easb]: [
    { id: "ba-easb-usd", bank: "Highlands Settlement Bank", accountName: "East Africa Specialty Buyers Ltd", number: "····4417", currency: "USD" },
    { id: "ba-easb-kes", bank: "Savannah Trust Bank", accountName: "East Africa Specialty Buyers Ltd", number: "····0982", currency: "KES" },
  ],
  [IDS.mombasa]: [{ id: "ba-mombasa-usd", bank: "Highlands Settlement Bank", accountName: "Mombasa Green Coffee Traders", number: "····2290", currency: "USD" }],
  [IDS.sunrise]: [{ id: "ba-sunrise-usd", bank: "Savannah Trust Bank", accountName: "Sunrise Agro Traders", number: "····7731", currency: "USD" }],
  [IDS.kilele]: [{ id: "ba-kilele-usd", bank: "Highlands Settlement Bank", accountName: "Kilele Agri Finance Ltd", number: "····6620", currency: "USD" }],
  [IDS.ziwa]: [{ id: "ba-ziwa-usd", bank: "Savannah Trust Bank", accountName: "Ziwa Microfinance Bank", number: "····3307", currency: "USD" }],
  [IDS.tana]: [{ id: "ba-tana-usd", bank: "Highlands Settlement Bank", accountName: "Tana Coffee Exporters Ltd", number: "····5108", currency: "USD" }],
};

/** Opening balances used while building history; reset to demo targets at the end. */
export const accounts: Account[] = [IDS.nyeri, IDS.kiriti, IDS.ngare, IDS.tumaini, IDS.lakeBasin, IDS.easb, IDS.mombasa, IDS.sunrise, IDS.tana, IDS.kilele, IDS.ziwa].map((pid) => ({
  id: "acc-" + pid.slice(4),
  participantId: pid,
  currency: "USD",
  balance: 0,
  held: 0,
  segregated: true,
  bankAccounts: BANK_ACCOUNTS[pid],
}));

export const DEMO_BALANCES: Record<string, number> = { [IDS.easb]: 60000, [IDS.mombasa]: 40000, [IDS.sunrise]: 20000 };

export const brokerClients: BrokerClient[] = [
  { id: "bc-mombasa", brokerId: IDS.riftValley, clientId: IDS.mombasa }, // disclosure acknowledged live in the demo
  { id: "bc-kiriti", brokerId: IDS.riftValley, clientId: IDS.kiriti, riskDisclosureAckAt: eatTime("2026-09-01", "09:00:00") },
];

export const config: MarketConfig = {
  clock: eatTime("2026-08-03", "09:00:00"),
  fxUsdKes: 129,
  holidays: ["2026-10-10", "2026-10-20", "2026-12-12", "2026-12-25", "2026-12-26", "2027-01-01"],
  fees: [
    { code: "exchange", label: "Exchange fee", rate: 0.003, payer: "both" },
    { code: "icl", label: "Investor compensation levy", rate: 0.0001, payer: "both", toConfirm: true },
    { code: "settlement", label: "Settlement provider fee", rate: 0.003, payer: "buyer" },
    { code: "broker", label: "Broker fee", rate: 0.01, payer: "buyer", brokeredOnly: true },
  ],
  priceDeviationPct: 0.15,
  withdrawalFeeUsd: 15,
  sandbox: {
    maxTransactionUsd: 25000,
    aggregateCapUsd: 250000,
    maxActiveParticipants: 20,
    maxActiveListings: 30,
    openContractIds: ["KDCM-COF-ARA-SPOT", "KDCM-COF-ROB-SPOT"],
    testStart: eatTime("2026-12-08", "00:00:00"),
    killSwitch: false,
    innovationLayer: false,
  },
  // D53: placeholders to confirm with KDCM and the pilot lender.
  financing: {
    maxLtvPct: 60,
    haircutPct: { AA: 10, AB: 10, PB: 15, C: 20, "*": 25 },
    alertLtvPct: 75,
    cureDays: 5,
    maturityNoticeDays: 5,
    totalCapUsd: 150000,
    perBorrowerCapUsd: 60000,
  },
};

export function baseSnapshot(): Snapshot {
  return structuredClone({
    collections: {
      participants, users, commodities, categories, qualityParameters, schemes, certifications: [], lots: [], warehouses,
      inventory: [], receipts: [], contracts, listings: [], sessions: [], orders: [], trades: [], settlements: [], saleResults: [], notifications: [], deliveries: [], statementLines: [], reconRuns: [], reconExceptions: [], pledges: [], pledgeValuations: [],
      accounts, accountEntries: [], holds: [], limits: [], alerts: [], brokerClients, deposits: [], withdrawals: [],
    },
    config,
    audit: [],
    seqs: { "sale:KDCM-COF-ARA-SPOT": 44 },
  });
}
