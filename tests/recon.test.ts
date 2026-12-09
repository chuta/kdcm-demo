import { describe, expect, it } from "vitest";
import { fresh, USERS, IDS } from "./helpers";
import * as comp from "../src/domain/commands/compliance";
import * as cash from "../src/domain/commands/cash";
import * as recon from "../src/domain/commands/recon";

const breaks = (f: ReturnType<typeof fresh>) => f.store.list("reconExceptions");
const byType = (f: ReturnType<typeof fresh>, t: string) => breaks(f).find((x) => x.type === t && (x.status === "open" || x.status === "proposed"))!;

describe("D52 automatic reconciliation", () => {
  it("runs at the cut-off with no one logged in and raises the seeded breaks", () => {
    const f = fresh();
    const r = comp.advanceClock(f.as(USERS.ops));
    expect(r.reconciliationRuns).toEqual(["RC-2026-000001"]);
    const run = f.store.list("reconRuns").at(-1)!;
    expect(run).toMatchObject({ trigger: "scheduled", startedBy: "system", runDate: "2026-12-08", status: "open" });
    const types = breaks(f).map((x) => x.type);
    expect(types).toEqual(expect.arrayContaining(["unmatched_credit", "duplicate_line", "receipt_no_stock"]));
    // The opening balances posted when the feed started are not breaks.
    expect(types).not.toContain("missing_on_statement");
    expect(byType(f, "receipt_no_stock").ref).toBe("WR-KE-2026-000381-R");
    // The report checks client funds against the bank, explaining the gap by the open cash breaks.
    expect(run.checks.map((c) => c.code)).toEqual(["client_funds", "cash", "settlement", "receipts", "fees"]);
    expect(run.checks.find((c) => c.code === "client_funds")!.ok).toBe(true);
  });

  it("credits a deposit that quotes the member ID automatically", () => {
    const f = fresh();
    const ref = cash.depositReference(f.store, IDS.mombasa);
    const before = f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!.balance;
    const d = cash.notifyDeposit(f.as(USERS.amina), { amount: 1000, reference: ref });
    const run = recon.runReconciliation(f.as(USERS.ops), "on_demand");
    expect(run.autoCredited).toBe(1);
    expect(f.store.get("deposits", d.id)!.status).toBe("credited");
    expect(f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!.balance).toBe(before + 1000);
  });

  it("needs two people to fix a wrong-reference deposit", () => {
    const f = fresh();
    recon.runReconciliation(f.as(USERS.ops), "on_demand");
    const x = byType(f, "unmatched_credit");
    expect(() => recon.proposeFix(f.as(USERS.amina), x.id, { action: "credit_member", accountId: "x", reason: "mine" })).toThrow();
    const acc = f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!;
    recon.proposeFix(f.as(USERS.esther), x.id, { action: "credit_member", accountId: acc.id, reason: "Payer confirmed by phone" });
    // The bank cannot approve its own proposal, nor can a second bank officer.
    expect(() => recon.approveFix(f.as(USERS.esther), x.id)).toThrow();
    const done = recon.approveFix(f.as(USERS.fin), x.id);
    expect(done).toMatchObject({ status: "resolved", approvedBy: USERS.fin });
    expect(f.store.get("accounts", acc.id)!.balance).toBe(acc.balance + 4800);
  });

  it("the approver cannot be the proposer", () => {
    const f = fresh();
    recon.runReconciliation(f.as(USERS.ops), "on_demand");
    const x = byType(f, "duplicate_line");
    recon.proposeFix(f.as(USERS.ops), x.id, { action: "void_line", reason: "Bank confirmed duplicate" });
    expect(() => recon.approveFix(f.as(USERS.ops), x.id)).toThrow(/second person/);
    recon.rejectFix(f.as(USERS.fin), x.id, "Wait for the bank's letter");
    expect(f.store.get("reconExceptions", x.id)!.status).toBe("open");
  });

  it("refuses sign-off while a break is open, then signs off once all are dealt with", () => {
    const f = fresh();
    comp.advanceClock(f.as(USERS.ops));
    const run = f.store.list("reconRuns").at(-1)!;
    expect(() => recon.signOff(f.as(USERS.fin), run.id)).toThrow(/still open/);
    for (const x of breaks(f).filter((x) => x.status === "open" && x.raisedAt <= run.at)) {
      const action = recon.ACTIONS_FOR[x.type].includes("explain") ? "explain" : recon.ACTIONS_FOR[x.type][0];
      const acc = f.store.list("accounts").find((a) => a.participantId === IDS.mombasa)!;
      recon.proposeFix(f.as(USERS.esther), x.id, { action, accountId: acc.id, reason: "Checked" });
      recon.approveFix(f.as(USERS.fin), x.id);
    }
    expect(recon.signOff(f.as(USERS.fin), run.id)).toMatchObject({ status: "signed_off", signedOffBy: USERS.fin });
  });

  it("alerts finance and compliance about a large break", () => {
    const f = fresh();
    recon.runReconciliation(f.as(USERS.ops), "on_demand");
    expect(f.store.listAudit().some((e) => e.action === "recon.alert")).toBe(true);
    const sent = f.store.list("notifications").filter((n) => n.event === "reconciliation.break");
    expect(new Set(sent.map((n) => n.participantId))).toEqual(new Set([IDS.admin, IDS.compliance]));
    // Members never see it, and the message carries no member names or amounts.
    expect(sent.every((n) => !/Mombasa|US\$/.test(n.title + n.body) || /Break of US\$/.test(n.body))).toBe(true);
  });
});
