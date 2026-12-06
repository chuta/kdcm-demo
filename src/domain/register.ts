// Public members register and market notices (D43). Derived from participants, contracts and the
// append-only audit log, so a notice can never disagree with what happened.
import { formatDate } from "./clock";
import type { Store } from "./store";
import type { ISODate, Participant, Role, TradingSession } from "./types";

export const MEMBER_CODES: Partial<Record<Role, { code: string; type: string }>> = {
  cooperative: { code: "PM", type: "Producer member" },
  buyer: { code: "TM", type: "Trading member" },
  broker: { code: "BM", type: "Broker member" },
  warehouse: { code: "WSP", type: "Warehouse service provider" },
  certifier: { code: "CSP", type: "Certification service provider" },
  bank: { code: "SB", type: "Settlement bank" },
};

export interface MemberEntry {
  memberId: string;
  participantId: string;
  name: string;
  code: string;
  type: string;
  region: string;
  status: "active" | "suspended" | "under_review";
  statusReason?: string;
  clients?: number; // brokers: authorized clients
}

/** Member IDs are stable: numbered within each type in registration order. Rejected applicants are not listed. */
export function memberRegister(store: Store): MemberEntry[] {
  const counters: Record<string, number> = {};
  const out: MemberEntry[] = [];
  for (const p of store.list("participants")) {
    const t = MEMBER_CODES[p.role];
    if (!t) continue;
    const n = (counters[t.code] = (counters[t.code] ?? 0) + 1);
    if (p.status === "rejected") continue;
    out.push({
      memberId: `KDCM-${t.code}-${String(n).padStart(3, "0")}`,
      participantId: p.id,
      name: p.name,
      code: t.code,
      type: t.type,
      region: p.region ?? "Nairobi",
      status: p.status === "approved" ? "active" : p.status === "suspended" ? "suspended" : "under_review",
      statusReason: p.status === "suspended" ? p.statusReason : undefined,
      clients: p.role === "broker" ? store.list("brokerClients").filter((b) => b.brokerId === p.id).length : undefined,
    });
  }
  return out;
}

export type NoticeKind = "admission" | "default" | "suspension" | "reinstatement" | "halt" | "resumption" | "kill_switch" | "contract";

export interface Notice {
  no: string; // KDCM/MN/2026/001
  at: ISODate;
  kind: NoticeKind;
  title: string;
  body: string;
  subject?: string; // participant id, for links and tests
}

const KIND_LABEL: Record<NoticeKind, string> = {
  admission: "Admission",
  default: "Declaration of default",
  suspension: "Suspension",
  reinstatement: "Reinstatement",
  halt: "Trading halt",
  resumption: "Trading resumed",
  kill_switch: "Market-wide stop",
  contract: "Contract approval",
};
export const noticeLabel = (k: NoticeKind) => KIND_LABEL[k];

export function publicNotices(store: Store): Notice[] {
  const members = new Map(memberRegister(store).map((m) => [m.participantId, m]));
  const who = (p: Participant) => `${p.name}${members.get(p.id) ? ` (${members.get(p.id)!.memberId})` : ""}`;
  const items: Omit<Notice, "no">[] = [];

  for (const c of store.list("contracts")) {
    if (!c.approvedAt) continue;
    items.push({
      at: c.approvedAt, kind: "contract",
      title: `${c.contractId} version ${c.version} approved`,
      body: `${c.name}. Approved by the CMA (simulated), reference ${c.regulatorRef ?? "—"}. ${c.changeNote ? `Change: ${c.changeNote}. ` : ""}Listings and trades keep the version they were made on.`,
    });
  }

  // Members admitted before the audit history began (seed data): the admission date is their identity check.
  const approvedInLog = new Set(store.listAudit().filter((e) => e.action === "participant.approved").map((e) => e.entityId));
  for (const p of store.list("participants")) {
    if (!MEMBER_CODES[p.role] || approvedInLog.has(p.id) || !["approved", "suspended"].includes(p.status) || !p.kyc) continue;
    items.push({ at: p.kyc.checkedAt, kind: "admission", subject: p.id, title: `${p.name} admitted`, body: `${who(p)} is admitted as a ${MEMBER_CODES[p.role]!.type.toLowerCase()}.` });
  }

  for (const e of store.listAudit()) {
    const p = e.entity === "participants" ? (e.after as Participant | null) : null;
    const s = e.entity === "sessions" ? (e.after as TradingSession | null) : null;
    switch (e.action) {
      case "participant.approved":
        if (p) items.push({ at: e.at, kind: "admission", subject: p.id, title: `${p.name} admitted`, body: `${who(p)} is admitted as a ${MEMBER_CODES[p.role]?.type.toLowerCase() ?? p.role} and may trade from ${formatDate(e.at)}.` });
        break;
      case "participant.defaulted":
        if (p) items.push({ at: e.at, kind: "default", subject: p.id, title: `${p.name} declared in default`, body: `${who(p)} is declared in default: it ${(p.statusReason ?? "did not pay by the prompt date").replace(/^Declared in default: /, "")}. The member is suspended from trading; its open bids are cancelled and the stock has been returned to the seller. The seller may relist.` });
        break;
      case "participant.suspended":
        if (p) items.push({ at: e.at, kind: "suspension", subject: p.id, title: `${p.name} suspended`, body: `${who(p)} is suspended from trading. Reason: ${p.statusReason ?? "not stated"}.` });
        break;
      case "participant.reinstated":
        if (p) items.push({ at: e.at, kind: "reinstatement", subject: p.id, title: `${p.name} reinstated`, body: `${who(p)} may trade again from ${formatDate(e.at)}.` });
        break;
      case "session.halted":
        if (s) items.push({ at: e.at, kind: "halt", title: `${s.name} halted`, body: `Trading in ${s.name} (${s.contractId}) is halted. Open bids stay in the book; no new orders are accepted until trading resumes.` });
        break;
      case "session.resumed":
        if (s) items.push({ at: e.at, kind: "resumption", title: `${s.name} resumed`, body: `Trading in ${s.name} (${s.contractId}) has resumed.` });
        break;
      case "market.kill_switch_on":
        items.push({ at: e.at, kind: "kill_switch", title: "All trading stopped", body: "The exchange has stopped all trading (kill switch). Every session is halted and new orders are refused." });
        break;
      case "market.kill_switch_off":
        items.push({ at: e.at, kind: "resumption", title: "Market-wide stop lifted", body: "The kill switch is off. Halted sessions resume when the operations desk reopens them." });
        break;
    }
  }

  items.sort((a, b) => a.at.localeCompare(b.at));
  const numbered = items.map((n, i) => ({ ...n, no: `KDCM/MN/${n.at.slice(0, 4)}/${String(i + 1).padStart(3, "0")}` }));
  return numbered.reverse(); // newest first
}
