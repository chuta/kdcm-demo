// Membership categories and what each application asks for. Pure data: the overview page
// and the application wizard both read it. Demo only: nothing here is stored.
// Fees and thresholds are illustrative, to be set by the exchange and agreed with the CMA.

export type FieldType = "text" | "number" | "email" | "tel" | "select" | "multi" | "textarea";
export type Check = "kraPin" | "email" | "phone" | "idNumber" | "positive" | "swift" | "year";

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  placeholder?: string;
  hint?: string;
  check?: Check;
  wide?: boolean;
}

export interface Doc {
  id: string;
  label: string;
  hint?: string;
  required: boolean;
}

export interface MemberType {
  id: string;
  code: string;
  name: string;
  role: string; // the participant role in the demo
  who: string;
  can: string[];
  cannot: string[];
  requirements: string[];
  fees: { admission: number; annual: number };
  netWorthKes?: number;
  regulator: { name: string; check: string };
  entityTypes: string[];
  fields: Field[];
  docs: Doc[];
  userRoles: string[];
  trades: boolean; // signs the risk disclosure and needs a settlement account
  persona: { user: string; title: string; sample: Sample };
}

export interface Person { name: string; position: string; idNumber: string; email: string; phone?: string }
export interface Owner { name: string; nationality: string; share: string }
export interface PlatformUser { name: string; email: string; role: string }
export interface Sample {
  values: Record<string, string | string[]>;
  contact: Person & { phone: string };
  signatories: Person[];
  owners: Owner[];
  users: PlatformUser[];
}

export const APPLICATION_FEE_KES = 5_000;
export const PROCESSING_DAYS = 15;

export const COUNTIES = [
  "Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo-Marakwet", "Embu", "Garissa", "Homa Bay", "Isiolo", "Kajiado", "Kakamega", "Kericho",
  "Kiambu", "Kilifi", "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale", "Laikipia", "Lamu", "Machakos", "Makueni", "Mandera", "Marsabit",
  "Meru", "Migori", "Mombasa", "Murang'a", "Nairobi", "Nakuru", "Nandi", "Narok", "Nyamira", "Nyandarua", "Nyeri", "Samburu", "Siaya",
  "Taita-Taveta", "Tana River", "Tharaka-Nithi", "Trans Nzoia", "Turkana", "Uasin Gishu", "Vihiga", "Wajir", "West Pokot",
];

/** Fields every applicant completes. Entity types come from the member type. */
export const COMMON_FIELDS: Field[] = [
  { key: "legalName", label: "Registered name", type: "text", required: true, wide: true },
  { key: "entityType", label: "Type of organization", type: "select", required: true },
  { key: "regNo", label: "Registration number", type: "text", required: true, hint: "As on the certificate of registration or incorporation" },
  { key: "kraPin", label: "KRA PIN", type: "text", required: true, check: "kraPin", placeholder: "P051234567X", hint: "A letter, 9 digits and a letter" },
  { key: "yearEstablished", label: "Year established", type: "number", required: true, check: "year" },
  { key: "county", label: "County", type: "select", options: COUNTIES, required: true },
  { key: "address", label: "Physical address", type: "text", required: true, wide: true, placeholder: "Building, street, town" },
  { key: "postal", label: "Postal address", type: "text", placeholder: "P.O. Box 123-10100" },
  { key: "website", label: "Website", type: "text", placeholder: "Optional" },
];

const COMMON_DOCS: Doc[] = [
  { id: "registration", label: "Certificate of registration or incorporation", required: true },
  { id: "kraPin", label: "KRA PIN certificate", required: true },
  { id: "taxCompliance", label: "Tax compliance certificate (current)", required: true },
  { id: "audited", label: "Latest audited financial statements", required: true },
  { id: "resolution", label: "Board or committee resolution appointing signatories", required: true },
  { id: "ids", label: "National ID or passport of each signatory", required: true },
];
const BANK_STATEMENTS: Doc = { id: "statements", label: "Bank statements, last 6 months", required: true };

export const MEMBER_TYPES: MemberType[] = [
  {
    id: "producer",
    code: "PM",
    name: "Producer member",
    role: "Producer / cooperative",
    who: "Cooperative societies, estates and farmer producer organizations that sell their own coffee.",
    can: ["List certified lots it owns", "Set reserve prices", "Receive payouts in KES through the settlement bank"],
    cannot: ["Buy on the exchange", "Trade for other parties"],
    requirements: ["Registered cooperative society, company or producer organization", "Coffee Directorate registration", "Coffee stored in a licensed warehouse", "Signed risk disclosure", "Completed KDCM onboarding training"],
    fees: { admission: 10_000, annual: 5_000 },
    regulator: { name: "Coffee Directorate", check: "Coffee Directorate registration confirmed" },
    entityTypes: ["Cooperative society", "Estate (company)", "Farmer producer organization"],
    fields: [
      { key: "directorateNo", label: "Coffee Directorate registration number", type: "text", required: true },
      { key: "farmers", label: "Farmer members", type: "number", required: true, check: "positive" },
      { key: "categories", label: "Coffee grown", type: "multi", options: ["Arabica", "Robusta"], required: true },
      { key: "annualBags", label: "Typical annual output (50 kg bags of clean coffee)", type: "number", required: true, check: "positive" },
      { key: "factories", label: "Factories or wet mills", type: "textarea", required: true, wide: true, placeholder: "One per line", hint: "Every lot stays traceable to its factory" },
    ],
    docs: [...COMMON_DOCS, BANK_STATEMENTS, { id: "bylaws", label: "Cooperative by-laws or articles of association", required: true }, { id: "directorate", label: "Coffee Directorate registration certificate", required: true }],
    userRoles: ["Listing officer", "Finance (payouts)", "Viewer"],
    trades: true,
    persona: {
      user: "Grace W.",
      title: "Nyeri Highlands Coffee Cooperative",
      sample: {
        values: {
          legalName: "Nyeri Highlands Coffee Cooperative", entityType: "Cooperative society", regNo: "CPR/NYERI/2019", kraPin: "P051672943K", yearEstablished: "1998",
          county: "Nyeri", address: "Gikanda Road, Karatina", postal: "P.O. Box 412-10101 Karatina", website: "",
          directorateNo: "CD/GR/2019/0412", farmers: "1840", categories: ["Arabica"], annualBags: "2600", factories: "Gikanda factory\nKagumo-ini factory",
        },
        contact: { name: "Grace W.", position: "Manager", idNumber: "24518832", email: "nyeri@example.org", phone: "+254 712 345 678" },
        signatories: [
          { name: "Grace W.", position: "Manager", idNumber: "24518832", email: "nyeri@example.org" },
          { name: "Joseph M.", position: "Chairman, management committee", idNumber: "11893402", email: "chair.nyeri@example.org" },
        ],
        owners: [{ name: "1,840 farmer members (cooperative society)", nationality: "Kenyan", share: "100" }],
        users: [{ name: "Grace W.", email: "nyeri@example.org", role: "Listing officer" }, { name: "Lucy N.", email: "finance.nyeri@example.org", role: "Finance (payouts)" }],
      },
    },
  },
  {
    id: "trading",
    code: "TM",
    name: "Trading member",
    role: "Buyer",
    who: "Exporters, roasters and dealers that buy coffee for their own account.",
    can: ["Bid for and buy lots for its own account", "Settle its own trades", "Take title to coffee in a licensed warehouse"],
    cannot: ["Trade for clients (that needs broker membership)"],
    requirements: ["Registered company", "Coffee Directorate dealer's licence", "Minimum net worth of KES 5 million (illustrative)", "Signed risk disclosure", "Completed KDCM onboarding training"],
    fees: { admission: 150_000, annual: 75_000 },
    netWorthKes: 5_000_000,
    regulator: { name: "Coffee Directorate", check: "Coffee dealer's licence confirmed" },
    entityTypes: ["Private limited company", "Public limited company", "Partnership"],
    fields: [
      { key: "buyerType", label: "Business", type: "select", options: ["Exporter", "Roaster", "Dealer", "Processor"], required: true },
      { key: "dealerLicence", label: "Coffee dealer's licence number", type: "text", required: true },
      { key: "netWorth", label: "Net worth (KES)", type: "number", required: true, check: "positive", hint: "Minimum KES 5,000,000 (illustrative)" },
      { key: "annualBags", label: "Expected annual purchases (50 kg bags)", type: "number", required: true, check: "positive" },
      { key: "markets", label: "Main destination markets", type: "text", wide: true, placeholder: "e.g. Germany, Japan, United States" },
    ],
    docs: [...COMMON_DOCS, BANK_STATEMENTS, { id: "cr12", label: "CR12 (current list of directors and shareholders)", required: true }, { id: "dealer", label: "Coffee dealer's licence", required: true }],
    userRoles: ["Trader", "Finance (payments)", "Viewer"],
    trades: true,
    persona: {
      user: "Daniel K.",
      title: "East Africa Specialty Buyers Ltd",
      sample: {
        values: {
          legalName: "East Africa Specialty Buyers Ltd", entityType: "Private limited company", regNo: "CPR/EASB/2019", kraPin: "P052118430M", yearEstablished: "2011",
          county: "Nairobi", address: "Riverside Drive, Westlands, Nairobi", postal: "P.O. Box 18830-00100 Nairobi", website: "",
          buyerType: "Exporter", dealerLicence: "CD/DL/2026/0188", netWorth: "48000000", annualBags: "6000", markets: "Germany, Japan, United States",
        },
        contact: { name: "Daniel K.", position: "Head of trading", idNumber: "27741109", email: "easb@example.org", phone: "+254 722 410 220" },
        signatories: [
          { name: "Daniel K.", position: "Head of trading", idNumber: "27741109", email: "easb@example.org" },
          { name: "Ruth A.", position: "Finance director", idNumber: "22906513", email: "finance.easb@example.org" },
        ],
        owners: [{ name: "Ruth A.", nationality: "Kenyan", share: "60" }, { name: "Coffee Partners Holdings (illustrative)", nationality: "Kenyan", share: "40" }],
        users: [{ name: "Daniel K.", email: "easb@example.org", role: "Trader" }, { name: "Ruth A.", email: "finance.easb@example.org", role: "Finance (payments)" }],
      },
    },
  },
  {
    id: "broker",
    code: "BM",
    name: "Broker member",
    role: "Broker",
    who: "Licensed commodity brokers that trade for themselves and for clients.",
    can: ["Buy and sell for its own account and for clients", "Onboard clients and record their risk disclosures", "Settle trades for its clients"],
    cannot: ["Hold client money outside segregated accounts"],
    requirements: ["Registered company", "CMA commodity broker licence (or application in the sandbox)", "Minimum net worth of KES 10 million (illustrative)", "A member–client agreement for every client", "Professional indemnity insurance", "Completed KDCM onboarding training"],
    fees: { admission: 250_000, annual: 125_000 },
    netWorthKes: 10_000_000,
    regulator: { name: "Capital Markets Authority", check: "CMA licence status confirmed" },
    entityTypes: ["Private limited company", "Public limited company"],
    fields: [
      { key: "cmaLicence", label: "CMA licence or application reference", type: "text", required: true },
      { key: "netWorth", label: "Net worth (KES)", type: "number", required: true, check: "positive", hint: "Minimum KES 10,000,000 (illustrative)" },
      { key: "clients", label: "Expected number of clients in the first year", type: "number", required: true, check: "positive" },
      { key: "clientAgreement", label: "Member–client agreement", type: "select", options: ["KDCM standard agreement", "Our own agreement (for review)"], required: true },
      { key: "indemnityInsurer", label: "Professional indemnity insurer", type: "text", required: true },
    ],
    docs: [...COMMON_DOCS, BANK_STATEMENTS, { id: "cr12", label: "CR12 (current list of directors and shareholders)", required: true }, { id: "cma", label: "CMA licence or application acknowledgment", required: true }, { id: "indemnity", label: "Professional indemnity insurance certificate", required: true }, { id: "clientAgreement", label: "Member–client agreement template", hint: "Only if not using the KDCM standard agreement", required: false }],
    userRoles: ["Dealer", "Client services", "Compliance officer"],
    trades: true,
    persona: {
      user: "Brian T.",
      title: "Rift Valley Commodity Brokers",
      sample: {
        values: {
          legalName: "Rift Valley Commodity Brokers", entityType: "Private limited company", regNo: "CPR/RIFTVALLEY/2019", kraPin: "P051903317Q", yearEstablished: "2015",
          county: "Nakuru", address: "Kenyatta Avenue, Nakuru", postal: "P.O. Box 3317-20100 Nakuru", website: "",
          cmaLicence: "CMA/SBX/2026/007", netWorth: "21500000", clients: "25", clientAgreement: "KDCM standard agreement", indemnityInsurer: "Highlands Assurance (illustrative)",
        },
        contact: { name: "Brian T.", position: "Managing director", idNumber: "29004417", email: "riftvalley@example.org", phone: "+254 733 118 904" },
        signatories: [
          { name: "Brian T.", position: "Managing director", idNumber: "29004417", email: "riftvalley@example.org" },
          { name: "Mercy C.", position: "Director", idNumber: "25530128", email: "mercy.riftvalley@example.org" },
        ],
        owners: [{ name: "Brian T.", nationality: "Kenyan", share: "55" }, { name: "Mercy C.", nationality: "Kenyan", share: "45" }],
        users: [{ name: "Brian T.", email: "riftvalley@example.org", role: "Dealer" }, { name: "Mercy C.", email: "mercy.riftvalley@example.org", role: "Compliance officer" }],
      },
    },
  },
  {
    id: "warehouse",
    code: "WSP",
    name: "Warehouse service provider",
    role: "Warehouse operator",
    who: "Licensed warehouses and dry mills that store coffee and issue electronic receipts.",
    can: ["Receive, weigh and store lots", "Issue electronic warehouse receipts through the central registry", "Release coffee when a trade settles"],
    cannot: ["Trade on the exchange", "Release coffee before settlement"],
    requirements: ["Warehouse licence from the Warehouse Receipt System Council", "Insurance for stored goods", "Calibrated scales and moisture meters", "Completed KDCM onboarding training"],
    fees: { admission: 100_000, annual: 50_000 },
    regulator: { name: "Warehouse Receipt System Council", check: "Warehouse licence confirmed with the Council" },
    entityTypes: ["Private limited company", "Public limited company", "Cooperative society"],
    fields: [
      { key: "wrscLicence", label: "Warehouse licence number", type: "text", required: true },
      { key: "sites", label: "Warehouse sites", type: "number", required: true, check: "positive" },
      { key: "capacity", label: "Total storage capacity (tonnes)", type: "number", required: true, check: "positive" },
      { key: "services", label: "Services offered", type: "multi", options: ["Storage", "Dry milling", "Grading", "Weighing", "Sampling"], required: true },
      { key: "insurer", label: "Insurer of stored goods", type: "text", required: true },
    ],
    docs: [...COMMON_DOCS, BANK_STATEMENTS, { id: "licence", label: "Warehouse licence", required: true }, { id: "insurance", label: "Insurance certificate for stored goods", required: true }, { id: "calibration", label: "Calibration certificates for scales and moisture meters", required: true }],
    userRoles: ["Intake clerk", "Release officer", "Warehouse manager"],
    trades: false,
    persona: {
      user: "Samuel O.",
      title: "Karibu Warehousing and Dry Mill",
      sample: {
        values: {
          legalName: "Karibu Warehousing and Dry Mill", entityType: "Private limited company", regNo: "CPR/KARIBU/2019", kraPin: "P051440286T", yearEstablished: "2004",
          county: "Nairobi", address: "Enterprise Road, Industrial Area, Nairobi", postal: "P.O. Box 44028-00100 Nairobi", website: "",
          wrscLicence: "WRSC/WH/2025/031", sites: "2", capacity: "12000", services: ["Storage", "Dry milling", "Grading", "Weighing", "Sampling"], insurer: "Highlands Assurance (illustrative)",
        },
        contact: { name: "Samuel O.", position: "Warehouse manager", idNumber: "23377190", email: "karibu@example.org", phone: "+254 701 220 145" },
        signatories: [
          { name: "Samuel O.", position: "Warehouse manager", idNumber: "23377190", email: "karibu@example.org" },
          { name: "Wanjiru K.", position: "Managing director", idNumber: "20185562", email: "md.karibu@example.org" },
        ],
        owners: [{ name: "Wanjiru K.", nationality: "Kenyan", share: "70" }, { name: "Samuel O.", nationality: "Kenyan", share: "30" }],
        users: [{ name: "Samuel O.", email: "karibu@example.org", role: "Warehouse manager" }, { name: "Peter O.", email: "intake.karibu@example.org", role: "Intake clerk" }],
      },
    },
  },
  {
    id: "certifier",
    code: "CSP",
    name: "Certification service provider",
    role: "Certification officer",
    who: "Accredited inspection bodies and laboratories that grade and certify lots.",
    can: ["Record inspection results against the exchange's certification schemes", "Approve or reject certifications", "Attach evidence such as cupping sheets"],
    cannot: ["Trade on the exchange", "Certify lots in which it has an interest"],
    requirements: ["Accreditation for the inspections it performs", "Licensed coffee liquorers", "A conflict-of-interest policy", "Completed KDCM onboarding training"],
    fees: { admission: 75_000, annual: 37_500 },
    regulator: { name: "Kenya Accreditation Service", check: "Accreditation confirmed" },
    entityTypes: ["Private limited company", "Public body", "Laboratory"],
    fields: [
      { key: "accreditationBody", label: "Accreditation body", type: "select", options: ["Kenya Accreditation Service (KENAS)", "Other recognized body"], required: true },
      { key: "accreditationNo", label: "Accreditation number", type: "text", required: true },
      { key: "schemes", label: "Schemes you will certify", type: "multi", options: ["KDCM quality inspection", "Rainforest Alliance", "Fairtrade", "Organic", "4C Coffee"], required: true },
      { key: "liquorers", label: "Licensed liquorers on staff", type: "number", required: true, check: "positive" },
      { key: "lab", label: "Laboratory location", type: "text", required: true },
    ],
    docs: [...COMMON_DOCS, { id: "accreditation", label: "Accreditation certificate and scope", required: true }, { id: "liquorers", label: "Liquorers' licences", required: true }, { id: "coi", label: "Conflict-of-interest policy", required: true }],
    userRoles: ["Inspector", "Liquorer", "Approver"],
    trades: false,
    persona: {
      user: "Joyce M.",
      title: "Kenya Coffee Quality Services",
      sample: {
        values: {
          legalName: "Kenya Coffee Quality Services", entityType: "Private limited company", regNo: "CPR/KCQS/2019", kraPin: "P051207754B", yearEstablished: "2009",
          county: "Nairobi", address: "Wakulima House, Haile Selassie Avenue, Nairobi", postal: "P.O. Box 20775-00100 Nairobi", website: "",
          accreditationBody: "Kenya Accreditation Service (KENAS)", accreditationNo: "KENAS/IB/2025/112", schemes: ["KDCM quality inspection", "Rainforest Alliance", "Fairtrade"], liquorers: "6", lab: "Nairobi",
        },
        contact: { name: "Joyce M.", position: "Head of inspection", idNumber: "26650881", email: "kcqs@example.org", phone: "+254 711 664 302" },
        signatories: [
          { name: "Joyce M.", position: "Head of inspection", idNumber: "26650881", email: "kcqs@example.org" },
          { name: "James M.", position: "Managing director", idNumber: "18744210", email: "md.kcqs@example.org" },
        ],
        owners: [{ name: "James M.", nationality: "Kenyan", share: "100" }],
        users: [{ name: "Joyce M.", email: "kcqs@example.org", role: "Approver" }, { name: "J. Mwangi", email: "liquorer.kcqs@example.org", role: "Liquorer" }],
      },
    },
  },
  {
    id: "bank",
    code: "SB",
    name: "Settlement bank",
    role: "Settlement bank",
    who: "Licensed banks that hold members' funds and settle trades.",
    can: ["Hold segregated client accounts for members", "Confirm payments under delivery versus payment", "Reconcile accounts daily with the exchange"],
    cannot: ["Trade on the exchange", "Use client funds for its own purposes"],
    requirements: ["Banking licence from the Central Bank of Kenya", "Segregated client accounts", "Same-day payment confirmation to the exchange", "AML/CFT policy", "Completed KDCM onboarding training"],
    fees: { admission: 300_000, annual: 150_000 },
    regulator: { name: "Central Bank of Kenya", check: "Banking licence confirmed" },
    entityTypes: ["Commercial bank", "Microfinance bank"],
    fields: [
      { key: "cbkLicence", label: "CBK licence number", type: "text", required: true },
      { key: "swift", label: "SWIFT/BIC code", type: "text", required: true, check: "swift", placeholder: "e.g. ZHSBKENA" },
      { key: "currencies", label: "Settlement currencies", type: "multi", options: ["KES", "USD"], required: true },
      { key: "rails", label: "Payment rails", type: "multi", options: ["RTGS", "PesaLink", "SWIFT", "Internal transfer"], required: true },
      { key: "reconContact", label: "Reconciliation desk email", type: "email", required: true, check: "email" },
    ],
    docs: [...COMMON_DOCS, { id: "cbk", label: "CBK banking licence", required: true }, { id: "aml", label: "AML/CFT policy", required: true }, { id: "segregation", label: "Description of segregated client account arrangements", required: true }],
    userRoles: ["Payments officer", "Reconciliation officer", "Relationship manager"],
    trades: false,
    persona: {
      user: "Esther W.",
      title: "Highlands Settlement Bank",
      sample: {
        values: {
          legalName: "Highlands Settlement Bank", entityType: "Commercial bank", regNo: "CPR/HSB/2019", kraPin: "P051300762R", yearEstablished: "1996",
          county: "Nairobi", address: "Upper Hill, Nairobi", postal: "P.O. Box 30076-00100 Nairobi", website: "",
          cbkLicence: "CBK/BL/1996/044", swift: "ZHSBKENA", currencies: ["KES", "USD"], rails: ["RTGS", "PesaLink", "SWIFT", "Internal transfer"], reconContact: "recon@example.org",
        },
        contact: { name: "Esther W.", position: "Head of settlement services", idNumber: "21907345", email: "hsb@example.org", phone: "+254 720 300 762" },
        signatories: [
          { name: "Esther W.", position: "Head of settlement services", idNumber: "21907345", email: "hsb@example.org" },
          { name: "Paul N.", position: "Chief operating officer", idNumber: "16620984", email: "coo.hsb@example.org" },
        ],
        owners: [{ name: "Listed on the Nairobi Securities Exchange (illustrative)", nationality: "Kenyan", share: "100" }],
        users: [{ name: "Esther W.", email: "hsb@example.org", role: "Payments officer" }, { name: "Kevin O.", email: "recon@example.org", role: "Reconciliation officer" }],
      },
    },
  },
  {
    id: "lender",
    code: "FM",
    name: "Financing member",
    role: "Lender",
    who: "Banks, microfinance institutions and development lenders that lend against electronic warehouse receipts.",
    can: ["Receive pledge requests from receipt holders who consent", "Approve or decline loans and record the lien", "Check any receipt by number", "Be paid first from the sale of pledged coffee"],
    cannot: ["Trade on the exchange", "See receipts not pledged or offered to it", "Ask KDCM to lend or to guarantee a loan"],
    requirements: ["Licence from the Central Bank of Kenya, or registration for development lenders", "Credit policy for warehouse receipt lending", "Due diligence on its directors and owners", "AML/CFT policy", "Completed KDCM onboarding training"],
    fees: { admission: 150_000, annual: 75_000 },
    regulator: { name: "Central Bank of Kenya", check: "Lending licence confirmed" },
    entityTypes: ["Commercial bank", "Microfinance bank", "Development finance institution", "SACCO"],
    fields: [
      { key: "licence", label: "Licence or registration number", type: "text", required: true },
      { key: "maxLtv", label: "Your maximum loan-to-value (%)", type: "number", required: true, check: "positive", hint: "Within the exchange maximum (60% in the sandbox)" },
      { key: "commodities", label: "Commodities you lend against", type: "multi", options: ["Coffee", "Maize", "Other"], required: true },
      { key: "creditContact", label: "Credit desk email", type: "email", required: true, check: "email" },
    ],
    docs: [...COMMON_DOCS, { id: "licence", label: "Lending licence or registration", required: true }, { id: "credit", label: "Credit policy for warehouse receipt lending", required: true }, { id: "aml", label: "AML/CFT policy", required: true }],
    userRoles: ["Credit officer", "Approver", "Collateral monitor"],
    trades: false,
    persona: {
      user: "Wanjiru N.",
      title: "Kilele Agri Finance Ltd",
      sample: {
        values: {
          legalName: "Kilele Agri Finance Ltd", entityType: "Microfinance bank", regNo: "CPR/KILELE/2018", kraPin: "P051418823K", yearEstablished: "2018",
          county: "Nairobi", address: "Kilimani, Nairobi", postal: "P.O. Box 41882-00100 Nairobi", website: "",
          licence: "CBK/MFB/2018/011", maxLtv: "60", commodities: ["Coffee", "Maize"], creditContact: "credit@example.org",
        },
        contact: { name: "Wanjiru N.", position: "Head of agri lending", idNumber: "24418770", email: "kilele@example.org", phone: "+254 722 418 823" },
        signatories: [
          { name: "Wanjiru N.", position: "Head of agri lending", idNumber: "24418770", email: "kilele@example.org" },
          { name: "Samson K.", position: "Chief executive", idNumber: "15530921", email: "ceo.kilele@example.org" },
        ],
        owners: [{ name: "Kilele Holdings Ltd (illustrative)", nationality: "Kenyan", share: "100" }],
        users: [{ name: "Wanjiru N.", email: "kilele@example.org", role: "Approver" }, { name: "Mark O.", email: "credit@example.org", role: "Credit officer" }],
      },
    },
  },
];

export const memberType = (id: string | undefined) => MEMBER_TYPES.find((t) => t.id === id);

export const kes = (n: number) => `KES ${n.toLocaleString("en-US")}`;

/** Sample settlement account for trading members (all settle at the demo's one settlement bank). */
export const SAMPLE_BANKING = { bank: "Highlands Settlement Bank (simulated)", branch: "Upper Hill", accountName: "", accountNo: "0120 4471 9930", currency: "USD" };
