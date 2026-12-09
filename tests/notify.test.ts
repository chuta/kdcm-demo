// D51: participant notifications (PRD v2, change 3).
import { describe, expect, it } from "vitest";
import * as cash from "../src/domain/commands/cash";
import * as notifications from "../src/domain/commands/notifications";
import * as trading from "../src/domain/commands/trading";
import * as parts from "../src/domain/commands/participants";
import { EVENTS, inbox, retryFailed, unreadCount } from "../src/domain/notify";
import { fresh, IDS, USERS } from "./helpers";

const sale49 = (f: ReturnType<typeof fresh>) => f.store.list("sessions").find((s) => s.name === "Sale 49")!;
const since = (f: ReturnType<typeof fresh>) => {
  const start = new Set(f.store.list("notifications").map((n) => n.id));
  return () => f.store.list("notifications").filter((n) => !start.has(n.id));
};

describe("D51: the event catalogue", () => {
  it("covers every event in the PRD table that the demonstrator has", () => {
    expect(EVENTS.map((e) => e.code)).toEqual(expect.arrayContaining([
      "membership.decision", "membership.suspension", "lot.received", "certification.update", "receipt.update", "listing.published",
      "catalogue.published", "bid.result", "sale.result", "payment.update", "stock.released", "payout.sent", "funds.movement", "security.code", "market.halt",
    ]));
  });
  it("money, obligations, suspensions, halts and one-time codes are mandatory by default", () => {
    const mandatory = EVENTS.filter((e) => e.defaults.mandatory).map((e) => e.code).sort();
    expect(mandatory).toEqual(["funds.movement", "market.halt", "membership.suspension", "payment.update", "payout.sent", "pledge.alert", "pledge.update", "reconciliation.break", "security.code"].sort());
  });
});

describe("D51: messages go to the right recipients only", () => {
  it("a deposit credited notifies the account holder only, on every mandatory channel", () => {
    const f = fresh();
    const fresh_ = since(f);
    const d = cash.notifyDeposit(f.as(USERS.daniel), { amount: 1000 });
    cash.creditDeposit(f.as(USERS.esther), d.id);
    const msgs = fresh_().filter((n) => n.event === "funds.movement");
    expect(msgs.map((n) => n.participantId)).toEqual([IDS.easb]);
    const ch = f.store.list("deliveries").filter((x) => x.notificationId === msgs[0].id).map((x) => x.channel).sort();
    expect(ch).toEqual(["email", "in_app", "sms"]);
  });
  it("a withdrawal request sends the one-time code by SMS only, never to the inbox", () => {
    const f = fresh();
    const fresh_ = since(f);
    const w = cash.requestWithdrawal(f.as(USERS.daniel), { amount: 100, bankAccountId: "ba-easb-usd" });
    const code = fresh_().find((n) => n.event === "security.code")!;
    expect(code.body).toContain(w.code);
    expect(f.store.list("deliveries").filter((x) => x.notificationId === code.id).map((x) => x.channel)).toEqual(["sms"]);
    expect(inbox(f.store, IDS.easb).some((n) => n.event === "security.code")).toBe(false);
  });
  it("a sale opening notifies buyers and brokers, not cooperatives", () => {
    const f = fresh();
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    const fresh_ = since(f);
    trading.openSession(f.as(USERS.ops), "KDCM-COF-ARA-SPOT");
    const roles = new Set(fresh_().filter((n) => n.event === "catalogue.published").map((n) => f.store.get("participants", n.participantId)!.role));
    expect([...roles].sort()).toEqual(["broker", "buyer"]);
  });
  it("a suspension notifies the member and compliance", () => {
    const f = fresh();
    const fresh_ = since(f);
    parts.suspendParticipant(f.as(USERS.comp), IDS.easb, "Investigation");
    const to = fresh_().filter((n) => n.event === "membership.suspension").map((n) => f.store.get("participants", n.participantId)!.role).sort();
    expect(to).toEqual(["buyer", "compliance"]);
  });
});

describe("D51: no buyer message reveals a reserve", () => {
  it("the seller's not-sold message has the gap; the bidder's messages have no reserve", () => {
    const f = fresh();
    const fresh_ = since(f);
    const l = f.listing("KD-0413"); // reserve 290
    trading.placeOrder(f.as(USERS.daniel), { listingId: l.id, price: 285, bags: 20 });
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    const msgs = fresh_();
    const seller = msgs.find((n) => n.participantId === l.sellerId && n.event === "sale.result")!;
    expect(seller.body).toContain("US$5 below your reserve of US$290");
    const buyer = msgs.filter((n) => n.participantId === IDS.easb);
    expect(buyer.length).toBeGreaterThan(0);
    for (const n of buyer) expect(`${n.title} ${n.body}`).not.toMatch(/290|reserve/i);
    // Every buyer and broker message in the seeded history is clean too.
    const buyers = new Set(f.store.list("participants").filter((p) => ["buyer", "broker"].includes(p.role)).map((p) => p.id));
    for (const n of f.store.list("notifications").filter((n) => buyers.has(n.participantId) && n.event !== "sale.result")) expect(n.body).not.toMatch(/reserve/i);
  });
});

describe("D51: preferences", () => {
  it("a member can switch an optional channel off, but not a mandatory one", () => {
    const f = fresh();
    expect(() => notifications.setPreference(f.as(USERS.daniel), { event: "funds.movement", channel: "email", on: false })).toThrow(/mandatory/);
    notifications.setPreference(f.as(USERS.daniel), { event: "bid.result", channel: "in_app", on: false });
    const fresh_ = since(f);
    trading.placeOrder(f.as(USERS.daniel), { listingId: f.listing("KD-0413").id, price: 295, bags: 10 });
    expect(fresh_().filter((n) => n.event === "bid.result")).toEqual([]);
  });
  it("a member can read messages in Swahili", () => {
    const f = fresh();
    notifications.setPreference(f.as(USERS.daniel), { lang: "sw" });
    const fresh_ = since(f);
    const d = cash.notifyDeposit(f.as(USERS.daniel), { amount: 1000 });
    cash.creditDeposit(f.as(USERS.esther), d.id);
    expect(fresh_().find((n) => n.event === "funds.movement")!.title).toMatch(/^Amana imewekwa/);
  });
  it("mark all read clears the unread count", () => {
    const f = fresh();
    expect(unreadCount(f.store, IDS.easb)).toBeGreaterThan(0);
    notifications.markRead(f.as(USERS.daniel));
    expect(unreadCount(f.store, IDS.easb)).toBe(0);
  });
});

describe("D51: the exchange configures events without code", () => {
  it("changing recipients takes effect at once", () => {
    const f = fresh();
    notifications.configureEvent(f.as(USERS.ops), "sale.result", { recipients: ["seller"] });
    const fresh_ = since(f);
    trading.placeOrder(f.as(USERS.daniel), { listingId: f.listing("KD-0413").id, price: 300, bags: 64 });
    trading.closeSession(f.as(USERS.ops), sale49(f).id);
    expect([...new Set(fresh_().filter((n) => n.event === "sale.result").map((n) => n.participantId))]).toEqual([IDS.kiriti]); // Kiriti sells two lots in Sale 49; the winning buyer is not told
    expect(() => notifications.configureEvent(f.as(USERS.daniel), "sale.result", { recipients: ["seller"] })).toThrow(/role cannot do this/);
    expect(() => notifications.configureEvent(f.as(USERS.ops), "sale.result", { recipients: ["everyone"] })).toThrow(/Recipients must be among/);
  });
});

describe("D51: delivery log", () => {
  it("logs every channel of every message, and retries a failed email", () => {
    const f = fresh();
    const n = f.store.list("notifications").filter((x) => x.event !== "security.code");
    const logged = new Set(f.store.list("deliveries").map((d) => d.notificationId));
    expect(n.every((x) => logged.has(x.id))).toBe(true);
    const d = f.store.list("deliveries").find((x) => x.channel === "email")!;
    f.store.put("deliveries", { ...d, status: "failed", attempts: 1, deliveredAt: undefined, error: "Recipient mail server unavailable (simulated)" });
    const r = retryFailed(f.store, f.store.getConfig().clock);
    expect(r).toMatchObject({ retried: 1, delivered: 1 });
    expect(f.store.get("deliveries", d.id)).toMatchObject({ status: "delivered", attempts: 2 });
  });
});
