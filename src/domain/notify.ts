// D51: participant notifications (PRD v2, change 3).
// A fixed catalogue of events, each raised by audit actions. Recipients, channels and whether an
// event is mandatory are configuration (MarketConfig.notificationEvents overrides these defaults).
// Every message is written in the same transaction as the change that caused it, so a change is
// never left without its notice. Email and SMS go through a simulated provider with a delivery log.
//
// Confidentiality: templates receive only the facts for their recipient. A buyer's message is
// built without the reserve or anyone else's balance; only the seller's sale result carries a gap.
import type { Store } from "./store";
import type { AuditEvent, Channel, Delivery, ISODate, Notification, NotificationEventSettings, Participant, Role } from "./types";

type Lang = "en" | "sw";
type Msg = { title: string; body: string; link?: string };
type Rec = Record<string, unknown>;

/** What a recipient rule resolves to: participant ids, each with the facts their message may use. */
interface Target { pid: string; as: string }

export interface EventDef {
  code: string;
  label: string;
  group: "Membership" | "Stock and receipts" | "Trading" | "Money" | "Financing" | "Market";
  /** Audit actions that raise it; an optional test on the event narrows it further. */
  actions: string[];
  when?: (e: AuditEvent, s: Store) => boolean;
  /** Recipient rules this event can use; `defaults` are switched on. */
  options: Record<string, string>;
  defaults: NotificationEventSettings;
  resolve: (e: AuditEvent, s: Store) => Target[];
  message: (e: AuditEvent, s: Store, t: Target, lang: Lang) => Msg;
}

// ---------- Helpers ----------

const usd = (n: number) => `US$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const kes = (n: number) => `KES ${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const after = <T = Rec>(e: AuditEvent) => (e.after ?? {}) as T;
const before = <T = Rec>(e: AuditEvent) => (e.before ?? {}) as T;
const pname = (s: Store, id?: string) => (id ? s.get("participants", id)?.name ?? id : "");
const byRole = (s: Store, role: Role) => s.list("participants").filter((p) => p.role === role && p.status === "approved").map((p) => p.id);
const members = (s: Store) => s.list("participants").filter((p) => p.status === "approved" && !["admin", "public"].includes(p.role)).map((p) => p.id);
const t = (pid: string | undefined, as: string): Target[] => (pid ? [{ pid, as }] : []);
const sw = (lang: Lang, en: Msg, swahili?: Msg): Msg => (lang === "sw" && swahili ? swahili : en);

function tradeOf(s: Store, settlementOrTradeId: string) {
  const st = s.get("settlements", settlementOrTradeId);
  return s.get("trades", st ? st.tradeId : settlementOrTradeId);
}

// ---------- The catalogue (PRD v2, change 3) ----------

export const EVENTS: EventDef[] = [
  {
    code: "membership.decision", label: "Membership application received, approved or rejected", group: "Membership",
    actions: ["participant.registered", "participant.approved", "participant.rejected"],
    options: { applicant: "Applicant" },
    defaults: { channels: ["in_app", "email"], recipients: ["applicant"], mandatory: false },
    resolve: (e) => t(e.entityId, "applicant"),
    message: (e) => {
      const p = after<Participant>(e);
      if (e.action === "participant.registered") return { title: "Application received", body: `We have received ${p.name}'s membership application. The exchange will review it.` };
      if (e.action === "participant.approved") return { title: "Membership approved", body: `${p.name} is now an approved member of the exchange.` };
      return { title: "Membership application not approved", body: `${p.name}'s application was not approved. Reason: ${p.statusReason ?? "see the exchange"}.` };
    },
  },
  {
    code: "membership.suspension", label: "Membership suspended or reinstated", group: "Membership",
    actions: ["participant.suspended", "participant.reinstated"],
    options: { member: "Member", compliance: "Compliance" },
    defaults: { channels: ["in_app", "email", "sms"], recipients: ["member", "compliance"], mandatory: true },
    resolve: (e, s) => [...t(e.entityId, "member"), ...byRole(s, "compliance").map((pid) => ({ pid, as: "compliance" }))],
    message: (e, _s, tg, lang) => {
      const p = after<Participant>(e);
      const susp = e.action === "participant.suspended";
      if (tg.as === "compliance") return { title: susp ? `${p.name} suspended` : `${p.name} reinstated`, body: susp ? `Suspended. Reason: ${p.statusReason ?? "—"}.` : "Reinstated; it can trade again." };
      return susp
        ? sw(lang, { title: "Your membership is suspended", body: `${p.name} can view but not trade. Reason: ${p.statusReason ?? "see the exchange"}.` }, { title: "Uanachama wako umesimamishwa", body: `${p.name} inaweza kutazama lakini haiwezi kufanya biashara. Sababu: ${p.statusReason ?? "wasiliana na soko"}.` })
        : sw(lang, { title: "Your membership is reinstated", body: `${p.name} can trade again.` }, { title: "Uanachama wako umerejeshwa", body: `${p.name} inaweza kufanya biashara tena.` });
    },
  },
  {
    code: "lot.received", label: "Lot received at the warehouse", group: "Stock and receipts",
    actions: ["inventory.received"],
    options: { depositor: "Depositor" },
    defaults: { channels: ["in_app", "email"], recipients: ["depositor"], mandatory: false },
    resolve: (e, s) => t(s.get("lots", after<{ lotId: string }>(e).lotId)?.depositorId, "depositor"),
    message: (e, s) => {
      const inv = after<{ lotId: string; bags: number; netKg: number; warehouseId: string }>(e);
      return { title: `${inv.lotId} received`, body: `${s.get("warehouses", inv.warehouseId)?.name ?? "The warehouse"} recorded ${inv.bags} bags, ${inv.netKg.toLocaleString()} kg net.`, link: `/lots/${inv.lotId}` };
    },
  },
  {
    code: "certification.update", label: "Certification approved, rejected or more information needed", group: "Stock and receipts",
    actions: ["certification.approved", "certification.rejected", "certification.info_requested", "certification.expiring"],
    options: { depositor: "Depositor", warehouse: "Warehouse" },
    defaults: { channels: ["in_app", "email"], recipients: ["depositor", "warehouse"], mandatory: false },
    resolve: (e, s) => {
      const lot = s.get("lots", after<{ lotId: string }>(e).lotId);
      const wh = lot && s.get("warehouses", lot.warehouseId);
      return [...t(lot?.depositorId, "depositor"), ...t(wh?.operatorId, "warehouse")];
    },
    message: (e, s) => {
      const c = after<{ lotId: string; schemeId: string; status: string; expiresAt?: ISODate; decisionNote?: string }>(e);
      const scheme = s.get("schemes", c.schemeId)?.name ?? "Certification";
      const what: Record<string, string> = {
        "certification.approved": "approved", "certification.rejected": "rejected", "certification.info_requested": "needs more information", "certification.expiring": `expires on ${c.expiresAt?.slice(0, 10)}`,
      };
      return { title: `${c.lotId}: ${scheme} ${what[e.action]}`, body: `${scheme} for lot ${c.lotId} ${what[e.action]}.${e.note && e.action !== "certification.expiring" ? ` ${e.note}` : ""}`, link: `/lots/${c.lotId}` };
    },
  },
  {
    code: "receipt.update", label: "Warehouse receipt issued, transferred or cancelled", group: "Stock and receipts",
    actions: ["receipt.issued", "receipt.transferred", "receipt.cancelled"],
    options: { holder: "Holder", previous: "Previous holder" },
    defaults: { channels: ["in_app", "email"], recipients: ["holder", "previous"], mandatory: false },
    resolve: (e) => {
      const a = after<{ holderId: string }>(e), b = before<{ holderId?: string }>(e);
      return [...t(a.holderId, "holder"), ...(b.holderId && b.holderId !== a.holderId ? t(b.holderId, "previous") : [])];
    },
    message: (e, _s, tg) => {
      const r = after<{ ref: string; lotId: string; bags: number }>(e);
      const verb = e.action === "receipt.issued" ? "issued to you" : e.action === "receipt.cancelled" ? "cancelled" : tg.as === "previous" ? "transferred to the buyer" : "transferred to you";
      return { title: `Receipt ${r.ref} ${verb}`, body: `Electronic warehouse receipt ${r.ref} for ${r.bags} bags of lot ${r.lotId} was ${verb}.`, link: `/lots/${r.lotId}` };
    },
  },
  {
    code: "listing.published", label: "Lot listed in a sale catalogue", group: "Trading",
    actions: ["listing.published"],
    options: { seller: "Seller", agent: "Seller's agent" },
    defaults: { channels: ["in_app", "email"], recipients: ["seller", "agent"], mandatory: false },
    resolve: (e, s) => {
      const l = after<{ sellerId: string }>(e);
      return [...t(l.sellerId, "seller"), ...s.list("brokerClients").filter((b) => b.clientId === l.sellerId).map((b) => ({ pid: b.brokerId, as: "agent" }))];
    },
    message: (e) => {
      const l = after<{ lotId: string; ref: string; bags: number; contractId: string }>(e);
      return { title: `${l.lotId} is in the catalogue`, body: `Listing ${l.ref} (${l.bags} bags, ${l.contractId}) was approved and published.`, link: `/lots/${l.lotId}` };
    },
  },
  {
    code: "catalogue.published", label: "Sale open for bids", group: "Trading",
    actions: ["session.opened"],
    options: { buyers: "Buyers", brokers: "Brokers" },
    defaults: { channels: ["in_app", "email"], recipients: ["buyers", "brokers"], mandatory: false },
    resolve: (_e, s) => [...byRole(s, "buyer").map((pid) => ({ pid, as: "buyers" })), ...byRole(s, "broker").map((pid) => ({ pid, as: "brokers" }))],
    message: (e, s) => {
      const x = after<{ name: string; contractId: string }>(e);
      const n = s.list("listings").filter((l) => l.contractId === x.contractId && l.status === "published").length;
      return { title: `${x.name} is open for bids`, body: `${x.name} (${x.contractId}) is open with ${n} lot${n === 1 ? "" : "s"} in the catalogue.`, link: "/buyer" };
    },
  },
  {
    code: "bid.result", label: "Bid accepted or refused, with the reason", group: "Trading",
    actions: ["order.placed", "order.rejected"],
    when: (e) => after<{ side: string }>(e).side === "buy",
    options: { bidder: "Bidder", broker: "Bidder's broker" },
    defaults: { channels: ["in_app"], recipients: ["bidder", "broker"], mandatory: false },
    resolve: (e) => {
      const o = after<{ participantId: string; brokerId?: string }>(e);
      return [...t(o.participantId, "bidder"), ...t(o.brokerId, "broker")];
    },
    message: (e, s) => {
      const o = after<{ ref: string; listingId: string; price: number; bags: number; rejectReason?: string }>(e);
      const lot = s.get("listings", o.listingId)?.lotId ?? "";
      return e.action === "order.rejected"
        ? { title: `Bid on ${lot} refused`, body: `${o.bags} bags at ${usd(o.price)}: ${o.rejectReason}`, link: `/lots/${lot}` }
        : { title: `Bid on ${lot} accepted`, body: `${o.bags} bags at ${usd(o.price)} (${o.ref}). Funds are held until the sale closes.`, link: `/lots/${lot}` };
    },
  },
  {
    code: "sale.result", label: "Lot sold or not sold", group: "Trading",
    actions: ["sale.sold", "sale.not_sold", "sale.awaiting_seller", "sale.accepted_below_reserve", "sale.declined", "sale.lapsed"],
    options: { seller: "Seller (with the gap to the reserve)", winners: "Winning bidders" },
    defaults: { channels: ["in_app", "email", "sms"], recipients: ["seller", "winners"], mandatory: false },
    resolve: (e, s) => {
      const r = after<{ sellerId: string; listingId: string; sessionId: string; outcome: string }>(e);
      const winners = r.outcome === "sold" ? [...new Set(s.list("trades").filter((x) => x.listingId === r.listingId && s.get("orders", x.buyOrderId)?.sessionId === r.sessionId).map((x) => x.buyerId))] : [];
      return [...t(r.sellerId, "seller"), ...winners.map((pid) => ({ pid, as: "winners" }))];
    },
    message: (e, s, tg) => {
      const r = after<{ lotId: string; sessionName: string; outcome: string; clearingPrice?: number; bagsSold: number; bestBid?: number; reserve: number; decisionUntil?: string }>(e);
      if (tg.as === "winners") {
        const mine = s.list("trades").filter((x) => x.lotId === r.lotId && x.buyerId === tg.pid).at(-1);
        return { title: `You bought ${r.lotId}`, body: `${mine?.bags ?? r.bagsSold} bags at ${usd(r.clearingPrice ?? 0)} in ${r.sessionName}. Pay within the settlement period.`, link: `/lots/${r.lotId}` };
      }
      // Seller only: the gap to the reserve.
      if (r.outcome === "sold") return { title: `${r.lotId} sold`, body: `${r.bagsSold} bags at ${usd(r.clearingPrice ?? 0)} in ${r.sessionName}.`, link: `/lots/${r.lotId}` };
      if (r.outcome === "awaiting_seller") return { title: `${r.lotId}: decide on the best bid`, body: `The best bid, ${usd(r.bestBid ?? 0)}, is ${usd(r.reserve - (r.bestBid ?? 0))} below your reserve of ${usd(r.reserve)}. Accept it by ${r.decisionUntil?.slice(11, 16)} UTC or the lot is not sold.`, link: `/lots/${r.lotId}` };
      const gap = r.bestBid !== undefined ? `The best bid, ${usd(r.bestBid)}, was ${usd(r.reserve - r.bestBid)} below your reserve of ${usd(r.reserve)}.` : "There were no bids.";
      return { title: `${r.lotId} not sold`, body: `${r.sessionName}: ${gap} The listing stays in the next sale unless you withdraw it.`, link: `/lots/${r.lotId}` };
    },
  },
  {
    code: "payment.update", label: "Payment due, confirmed or overdue", group: "Money",
    actions: ["settlement.created", "settlement.payment_confirmed", "settlement.failed"],
    options: { buyer: "Buyer", seller: "Seller", bank: "Settlement bank" },
    defaults: { channels: ["in_app", "email", "sms"], recipients: ["buyer", "seller", "bank"], mandatory: true },
    resolve: (e, s) => {
      const tr = tradeOf(s, after<{ tradeId: string }>(e).tradeId);
      if (!tr) return [];
      return [...t(tr.buyerId, "buyer"), ...t(tr.sellerId, "seller"), ...byRole(s, "bank").map((pid) => ({ pid, as: "bank" }))];
    },
    message: (e, s, tg, lang) => {
      const st = after<{ tradeId: string; deadline: string }>(e);
      const tr = tradeOf(s, st.tradeId)!;
      const due = st.deadline.slice(0, 10);
      if (e.action === "settlement.created") {
        return tg.as === "buyer"
          ? sw(lang, { title: `Payment due for ${tr.ref}`, body: `Pay ${usd(tr.buyerTotal)} for ${tr.bags} bags of ${tr.lotId} by ${due}.`, link: `/trades/${tr.id}` }, { title: `Malipo yanadaiwa: ${tr.ref}`, body: `Lipa ${usd(tr.buyerTotal)} kwa magunia ${tr.bags} ya ${tr.lotId} kabla ya ${due}.`, link: `/trades/${tr.id}` })
          : { title: `${tr.ref} awaiting payment`, body: `${tr.bags} bags of ${tr.lotId}; settlement due by ${due}.`, link: `/trades/${tr.id}` };
      }
      if (e.action === "settlement.payment_confirmed") return { title: `Payment confirmed for ${tr.ref}`, body: `The settlement bank confirmed payment for ${tr.bags} bags of ${tr.lotId}.`, link: `/trades/${tr.id}` };
      return { title: `${tr.ref} not settled`, body: `${tr.ref} was not completed by ${due} and has failed.`, link: `/trades/${tr.id}` };
    },
  },
  {
    code: "stock.released", label: "Stock released to the buyer", group: "Stock and receipts",
    actions: ["settlement.release_confirmed"],
    options: { buyer: "Buyer", seller: "Seller" },
    defaults: { channels: ["in_app", "email"], recipients: ["buyer", "seller"], mandatory: false },
    resolve: (e, s) => {
      const tr = tradeOf(s, after<{ tradeId: string }>(e).tradeId);
      return tr ? [...t(tr.buyerId, "buyer"), ...t(tr.sellerId, "seller")] : [];
    },
    message: (e, s) => {
      const tr = tradeOf(s, after<{ tradeId: string }>(e).tradeId)!;
      return { title: `Release confirmed for ${tr.ref}`, body: `The warehouse confirmed the release of ${tr.bags} bags of ${tr.lotId} (${after<{ releaseRef: string }>(e).releaseRef}).`, link: `/trades/${tr.id}` };
    },
  },
  {
    code: "payout.sent", label: "Payout sent", group: "Money",
    actions: ["settlement.settled"],
    options: { seller: "Seller" },
    defaults: { channels: ["in_app", "email", "sms"], recipients: ["seller"], mandatory: true },
    resolve: (e, s) => t(tradeOf(s, after<{ tradeId: string }>(e).tradeId)?.sellerId, "seller"),
    message: (e, s, _tg, lang) => {
      const st = after<{ tradeId: string; payoutKes: number }>(e);
      const tr = tradeOf(s, st.tradeId)!;
      return sw(lang,
        { title: `Payout sent: ${kes(st.payoutKes)}`, body: `${tr.ref} settled. ${kes(st.payoutKes)} for ${tr.bags} bags of ${tr.lotId} is on its way to your bank.`, link: `/trades/${tr.id}` },
        { title: `Malipo yametumwa: ${kes(st.payoutKes)}`, body: `${tr.ref} imekamilika. ${kes(st.payoutKes)} kwa magunia ${tr.bags} ya ${tr.lotId} yanatumwa kwa benki yako.`, link: `/trades/${tr.id}` });
    },
  },
  {
    code: "funds.movement", label: "Deposit credited; withdrawal requested or paid", group: "Money",
    actions: ["deposit.credited", "withdrawal.requested", "withdrawal.completed", "withdrawal.cancelled"],
    options: { holder: "Account holder" },
    defaults: { channels: ["in_app", "email", "sms"], recipients: ["holder"], mandatory: true },
    resolve: (e) => t(after<{ participantId: string }>(e).participantId, "holder"),
    message: (e, _s, _tg, lang) => {
      const x = after<{ ref: string; amount: number; fee?: number; bankRef?: string; cancelReason?: string }>(e);
      switch (e.action) {
        case "deposit.credited": return sw(lang, { title: `Deposit credited: ${usd(x.amount)}`, body: `${x.ref}: ${usd(x.amount)} is now available to bid.`, link: "/buyer" }, { title: `Amana imewekwa: ${usd(x.amount)}`, body: `${x.ref}: ${usd(x.amount)} sasa inapatikana kwa zabuni.`, link: "/buyer" });
        case "withdrawal.requested": return { title: `Withdrawal requested: ${usd(x.amount)}`, body: `${x.ref}: ${usd(x.amount)} plus a ${usd(x.fee ?? 0)} fee is held until you confirm with your one-time code.`, link: "/buyer" };
        case "withdrawal.completed": return sw(lang, { title: `Withdrawal paid: ${usd(x.amount)}`, body: `${x.ref} was paid to your bank (${x.bankRef}).`, link: "/buyer" }, { title: `Utoaji umelipwa: ${usd(x.amount)}`, body: `${x.ref} imelipwa kwa benki yako (${x.bankRef}).`, link: "/buyer" });
        default: return { title: `Withdrawal cancelled`, body: `${x.ref} was cancelled${x.cancelReason ? `: ${x.cancelReason}` : ""}. The funds are available again.`, link: "/buyer" };
      }
    },
  },
  {
    code: "security.code", label: "One-time code for withdrawals", group: "Money",
    actions: ["withdrawal.requested"],
    options: { holder: "Account holder" },
    defaults: { channels: ["sms"], recipients: ["holder"], mandatory: true },
    resolve: (e) => t(after<{ participantId: string }>(e).participantId, "holder"),
    message: (e, _s, _tg, lang) => {
      const x = after<{ ref: string; code: string }>(e);
      return sw(lang, { title: "KDCM one-time code", body: `${x.code} is your code for withdrawal ${x.ref}. Never share it.` }, { title: "Nambari ya siri ya KDCM", body: `${x.code} ni nambari yako ya utoaji ${x.ref}. Usiishiriki.` });
    },
  },
  {
    code: "pledge.update", label: "Pledge offered, approved or declined; sale consent; lender paid; lien released", group: "Financing",
    actions: ["pledge.requested", "pledge.withdrawn", "pledge.approved", "pledge.declined", "pledge.claim_reported", "pledge.sale_consented", "pledge.paid_from_sale", "pledge.repaid", "pledge.released"],
    options: { borrower: "Borrower (the receipt holder)", lender: "Lender" },
    defaults: { channels: ["in_app", "email"], recipients: ["borrower", "lender"], mandatory: true },
    resolve: (e) => {
      const p = after<{ borrowerId: string; lenderId: string }>(e);
      if (e.action === "pledge.requested" || e.action === "pledge.withdrawn") return t(p.lenderId, "lender");
      if (["pledge.approved", "pledge.declined", "pledge.claim_reported", "pledge.sale_consented"].includes(e.action)) return t(p.borrowerId, "borrower");
      return [...t(p.borrowerId, "borrower"), ...t(p.lenderId, "lender")];
    },
    message: (e, s, tg) => {
      const p = after<{ ref: string; lotId: string; principal: number; amountDue: number; borrowerId: string; lenderId: string }>(e);
      const link = tg.as === "lender" ? "/lender" : "/financing";
      switch (e.action) {
        case "pledge.requested": return { title: `Pledge request ${p.ref}: lot ${p.lotId}`, body: `${pname(s, p.borrowerId)} offers its receipt for lot ${p.lotId} and asks for ${usd(p.principal)}. Consent to show it to you is recorded.`, link };
        case "pledge.withdrawn": return { title: `Pledge request ${p.ref} withdrawn`, body: `The borrower withdrew the request for lot ${p.lotId}; its consent has ended.`, link };
        case "pledge.approved": return { title: `Pledge ${p.ref} approved: lot ${p.lotId} is pledged`, body: `${pname(s, p.lenderId)} approved ${usd(p.principal)}. The lot cannot be listed, transferred or pledged again until the lien is released.`, link };
        case "pledge.declined": return { title: `Pledge request ${p.ref} declined`, body: `${pname(s, p.lenderId)}: ${e.note ?? ""}`, link };
        case "pledge.claim_reported": return { title: `Amount due on ${p.ref}: ${usd(p.amountDue)}`, body: `${pname(s, p.lenderId)} reported the amount it is owed. Interest is set by the lender.`, link };
        case "pledge.sale_consented": return { title: `You may sell lot ${p.lotId}`, body: `${pname(s, p.lenderId)} consents to a sale. It is paid ${usd(p.amountDue)} first from the proceeds; the balance is yours.`, link };
        case "pledge.paid_from_sale": return { title: `${p.ref}: lender paid from the sale`, body: e.note ?? "", link };
        case "pledge.repaid": return { title: `${p.ref} repaid: lien released on lot ${p.lotId}`, body: "The lender confirmed repayment. The receipt is free to list or pledge.", link };
        default: return { title: `${p.ref}: lien released on lot ${p.lotId}`, body: e.note ?? "", link };
      }
    },
  },
  {
    code: "pledge.alert", label: "Collateral value below the trigger; loan maturity near", group: "Financing",
    actions: ["pledge.value_alert", "pledge.maturity_near"],
    options: { borrower: "Borrower (the receipt holder)", lender: "Lender" },
    defaults: { channels: ["in_app", "email", "sms"], recipients: ["borrower", "lender"], mandatory: true },
    resolve: (e) => { const p = after<{ borrowerId: string; lenderId: string }>(e); return [...t(p.borrowerId, "borrower"), ...t(p.lenderId, "lender")]; },
    message: (e, _s, tg, lang) => {
      const p = after<{ ref: string; lotId: string }>(e);
      const link = tg.as === "lender" ? "/lender" : "/financing";
      return e.action === "pledge.value_alert"
        ? sw(lang, { title: `Collateral alert on ${p.ref} (lot ${p.lotId})`, body: `${e.note}.`, link }, { title: `Tahadhari ya dhamana ${p.ref} (lot ${p.lotId})`, body: `Thamani ya kahawa iliyowekwa dhamana imeshuka. ${e.note}.`, link })
        : { title: `${p.ref} matures soon`, body: `${e.note}. Repay, or agree a sale with the lender.`, link };
    },
  },
  {
    code: "reconciliation.break", label: "Reconciliation break needs attention (large or ageing)", group: "Money",
    actions: ["recon.alert"],
    options: { finance: "Exchange finance", compliance: "Compliance" },
    defaults: { channels: ["in_app", "email"], recipients: ["finance", "compliance"], mandatory: true },
    resolve: (_e, s) => s.list("participants").flatMap((p): Target[] =>
      p.role === "admin" ? [{ pid: p.id, as: "finance" }] : p.role === "compliance" ? [{ pid: p.id, as: "compliance" }] : []),
    message: (e) => {
      const x = after<{ ref: string; type: string }>(e);
      return { title: `Reconciliation break: ${x.type.replace(/_/g, " ")}`, body: `${e.note ?? "A break needs attention"} (${x.ref}). Open the reconciliation screen for the details.`, link: "/reconciliation" };
    },
  },
  {
    code: "market.halt", label: "Trading halted or resumed; participant default", group: "Market",
    actions: ["session.halted", "session.resumed", "market.kill_switch_on", "market.kill_switch_off", "participant.defaulted"],
    options: { members: "All members" },
    defaults: { channels: ["in_app", "email"], recipients: ["members"], mandatory: true },
    resolve: (_e, s) => members(s).map((pid) => ({ pid, as: "members" })),
    message: (e, s, _tg, lang) => {
      switch (e.action) {
        case "session.halted": return sw(lang, { title: `${after<{ name: string }>(e).name} halted`, body: "Trading is paused. Open bids stay in the book; no new bids are accepted until it resumes.", link: "/notices" }, { title: `${after<{ name: string }>(e).name} imesimamishwa`, body: "Biashara imesitishwa kwa muda.", link: "/notices" });
        case "session.resumed": return { title: `${after<{ name: string }>(e).name} resumed`, body: "Trading has resumed.", link: "/notices" };
        case "market.kill_switch_on": return sw(lang, { title: "All trading stopped", body: "The exchange switched the kill switch on. No orders are accepted.", link: "/notices" }, { title: "Biashara yote imesimamishwa", body: "Soko limesimamisha biashara yote.", link: "/notices" });
        case "market.kill_switch_off": return { title: "Trading may resume", body: "The kill switch is off. Sessions resume when the exchange reopens them.", link: "/notices" };
        default: return { title: `Default declared: ${pname(s, e.entityId)}`, body: e.note ?? "A participant was declared in default.", link: "/notices" };
      }
    },
  },
];

const BY_ACTION = new Map<string, EventDef[]>();
for (const ev of EVENTS) for (const a of ev.actions) BY_ACTION.set(a, [...(BY_ACTION.get(a) ?? []), ev]);

/** An event's settings: defaults, changed by configuration. */
export function eventSettings(s: Store, ev: EventDef): NotificationEventSettings {
  const o = s.getConfig().notificationEvents?.[ev.code] ?? {};
  return { ...ev.defaults, ...o };
}

// ---------- Simulated provider ----------

/** Where a member's email and SMS go (illustrative). */
export function contactFor(p: Participant, channel: Channel): string {
  if (channel === "email") return p.contactEmail;
  if (channel === "sms") {
    let h = 0;
    for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) % 1000;
    return `+254 7·· ··· ${String(h).padStart(3, "0")}`;
  }
  return "Inbox";
}

/**
 * The simulated email and SMS provider. Deterministic so the demo can show a retry: every
 * tenth message's first email attempt is refused by the receiving server.
 */
function providerAccepts(d: Pick<Delivery, "channel" | "attempts">, seq: number): { ok: boolean; error?: string } {
  if (d.channel === "email" && d.attempts === 1 && seq % 10 === 0) return { ok: false, error: "Recipient mail server unavailable (simulated)" };
  return { ok: true };
}

const MAX_ATTEMPTS = 3;

// ---------- Dispatch ----------

/** Called for every audit event, inside the command's transaction. */
export function dispatch(s: Store, e: AuditEvent): void {
  const defs = BY_ACTION.get(e.action);
  if (!defs) return;
  for (const ev of defs) {
    if (ev.when && !ev.when(e, s)) continue;
    const set = eventSettings(s, ev);
    const seen = new Set<string>();
    for (const tg of ev.resolve(e, s)) {
      if (!set.recipients.includes(tg.as) || seen.has(tg.pid)) continue;
      seen.add(tg.pid);
      send(s, ev, set, e, tg);
    }
  }
}

function send(s: Store, ev: EventDef, set: NotificationEventSettings, e: AuditEvent, tg: Target): void {
  const p = s.get("participants", tg.pid);
  if (!p) return;
  const off = new Set(set.mandatory ? [] : p.notificationPrefs?.off ?? []);
  const channels = set.channels.filter((c) => !off.has(`${ev.code}:${c}`));
  if (!channels.length) return;
  const lang = p.notificationPrefs?.lang ?? "en";
  const msg = ev.message(e, s, tg, lang);
  const n: Notification = {
    id: `nt_${s.nextSeq("id:NT")}`, participantId: p.id, event: ev.code, title: msg.title, body: msg.body, link: msg.link, lang,
    at: e.at, sourceAction: e.action, sourceId: e.entityId,
    // An SMS-only message (a one-time code) is not kept in the inbox.
    ...(channels.includes("in_app") ? {} : { readAt: e.at }),
  };
  s.put("notifications", n);
  for (const channel of channels) {
    const seq = s.nextSeq("id:DL");
    const d: Delivery = { id: `dl_${seq}`, notificationId: n.id, participantId: p.id, event: ev.code, channel, to: contactFor(p, channel), status: "delivered", attempts: 1, lastAttemptAt: e.at };
    const r = providerAccepts(d, seq);
    s.put("deliveries", r.ok ? { ...d, deliveredAt: e.at } : { ...d, status: "failed", error: r.error });
  }
}

/** Retry failed email and SMS (run when the demo clock moves, or on demand). Repeated failure is flagged. */
export function retryFailed(s: Store, now: ISODate): { retried: number; delivered: number; flagged: number } {
  let retried = 0, delivered = 0, flagged = 0;
  for (const d of s.list("deliveries").filter((x) => x.status === "failed")) {
    retried++;
    const attempts = d.attempts + 1;
    const r = providerAccepts({ channel: d.channel, attempts }, Number(d.id.slice(3)));
    if (r.ok) { delivered++; s.put("deliveries", { ...d, attempts, status: "delivered", lastAttemptAt: now, deliveredAt: now, error: undefined }); }
    else if (attempts >= MAX_ATTEMPTS) { flagged++; s.put("deliveries", { ...d, attempts, status: "flagged", lastAttemptAt: now, error: r.error }); }
    else s.put("deliveries", { ...d, attempts, lastAttemptAt: now, error: r.error });
  }
  return { retried, delivered, flagged };
}

/** Messages for one member, newest first. */
export function inbox(s: Store, participantId: string) {
  return s.list("notifications").filter((n) => n.participantId === participantId && n.event !== "security.code").sort((a, b) => b.at.localeCompare(a.at) || Number(b.id.slice(3)) - Number(a.id.slice(3)));
}

export function unreadCount(s: Store, participantId: string): number {
  return s.list("notifications").filter((n) => n.participantId === participantId && !n.readAt).length;
}
