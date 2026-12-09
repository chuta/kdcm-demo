// Explicit transition tables (PRD "State machines", amended by DECISIONS.md).
// Any transition not listed is refused.
import { refuse } from "./errors";

type Table = Record<string, Record<string, string>>; // from -> to -> trigger description

export const MACHINES = {
  participant: {
    pending: { approved: "admin approves", rejected: "admin rejects" },
    approved: { suspended: "compliance suspends" },
    suspended: { approved: "compliance reinstates" },
    rejected: {},
  },
  inventory: {
    received: { in_certification: "warehouse sends for certification" },
    in_certification: { available: "required certification approved", rejected: "required certification rejected" },
    available: { reserved: "listing published", pledged: "pledged to lender" },
    pledged: { available: "pledge released", reserved: "listed with the lender's consent (D53)" },
    reserved: { available: "listing withdrawn, expired or filled elsewhere", traded: "trade executed", pledged: "listing ended; the lien remains (D53)" },
    // traded -> available is DECISIONS D14: a failed settlement returns stock to the seller.
    traded: { released: "settlement complete", available: "settlement failed" },
    released: {},
    rejected: {},
  },
  certification: {
    pending: { approved: "certifier approves", rejected: "certifier rejects", info_requested: "certifier asks for more information" },
    info_requested: { pending: "resubmitted" },
    approved: { expired: "expiry date passes" },
    rejected: {},
    expired: {},
  },
  receipt: {
    issued: { encumbered: "listed", pledged: "lender approves a pledge (D53)", cancelled: "admin cancels" },
    pledged: { issued: "lien released after the lender is paid", encumbered: "listed with the lender's consent" },
    encumbered: { issued: "encumbrance released", pledged: "listing ended; the lien remains", transferred: "settled to buyer", cancelled: "admin cancels" },
    transferred: { cancelled: "admin cancels" },
    cancelled: {},
  },
  contract: {
    draft: { submitted: "admin submits to CMA" },
    submitted: { approved: "CMA approves (simulated)", draft: "CMA returns for changes (simulated)" },
    approved: { superseded: "new version approved" },
    superseded: {},
  },
  listing: {
    draft: { pending_approval: "seller submits", withdrawn: "seller withdraws" },
    pending_approval: { published: "admin publishes", withdrawn: "seller withdraws or admin declines" },
    published: { filled: "fully traded", withdrawn: "seller withdraws or certification lapses", expired: "validity date passes" },
    filled: {},
    withdrawn: {},
    expired: {},
  },
  order: {
    open: { partially_filled: "partial fill", filled: "full fill", cancelled: "owner cancels", expired: "session closes unfilled" },
    partially_filled: { filled: "full fill", cancelled: "owner cancels", expired: "session closes" },
    filled: {},
    cancelled: {},
    rejected: {},
    expired: {},
  },
  settlement: {
    pending: { processing: "first confirmation", failed: "T+5 passes", disputed: "party raises dispute" },
    processing: { settled: "payment and release both confirmed", failed: "T+5 passes", disputed: "party raises dispute" },
    disputed: { processing: "compliance resolves", failed: "compliance fails the trade" },
    settled: {},
    failed: {},
  },
  session: {
    closed: { open: "admin opens" },
    open: { closed: "admin closes", halted: "admin, compliance or kill switch halts" },
    halted: { open: "admin resumes", closed: "admin closes" },
  },
} satisfies Record<string, Table>;

export type MachineName = keyof typeof MACHINES;

export function canTransition(machine: MachineName, from: string, to: string): boolean {
  const row = (MACHINES[machine] as Table)[from];
  return !!row && to in row;
}

/** Throws a plain-language refusal if the transition is not in the table. */
export function assertTransition(machine: MachineName, from: string, to: string, label?: string): void {
  if (from === to) return;
  if (!canTransition(machine, from, to)) {
    refuse(
      "invalid_transition",
      `${label ?? machine} cannot move from "${from.replace(/_/g, " ")}" to "${to.replace(/_/g, " ")}".`,
      { machine, from, to },
    );
  }
}
