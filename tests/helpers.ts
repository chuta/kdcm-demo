import { readFileSync } from "node:fs";
import { Ctx } from "../src/domain/context";
import { InMemoryStore, type Snapshot } from "../src/domain/store";
import { users, USERS, IDS } from "../seed/base";

const seed: Snapshot = JSON.parse(readFileSync(new URL("../seed/seed.json", import.meta.url), "utf8"));

export { USERS, IDS };

export function fresh() {
  const store = new InMemoryStore(structuredClone(seed));
  const as = (userId: string) => {
    const u = users.find((x) => x.id === userId)!;
    return new Ctx(store, { userId: u.id, participantId: u.participantId, role: u.role });
  };
  const setClock = (iso: string) => store.putConfig({ ...store.getConfig(), clock: iso });
  const listing = (lotId: string) => store.list("listings").find((l) => l.lotId === lotId && ["pending_approval", "published"].includes(l.status))!;
  return { store, as, setClock, listing, sys: () => Ctx.system(store) };
}

import * as parts from "../src/domain/commands/participants";
import * as wh from "../src/domain/commands/warehouse";
import * as cert from "../src/domain/commands/certify";
import * as listings from "../src/domain/commands/listings";
import { addDays } from "../src/domain/clock";

/** Take the hero lot to a receipted, available state; optionally list and publish it. */
export function prepareHero(f: ReturnType<typeof fresh>, opts: { publish?: boolean } = {}) {
  const { as, store } = f;
  parts.approveParticipant(as(USERS.ops), IDS.nyeri);
  wh.recordIntake(as(USERS.samuel), { lotId: "KD-0412", bags: 40, netKg: 2004, grade: "AA", moisturePct: 10.8, location: "Bay B-07" });
  wh.sendForCertification(as(USERS.samuel), "KD-0412");
  const q = cert.recordCertification(as(USERS.joyce), {
    lotId: "KD-0412", schemeId: "sch-kdcm-quality", inspector: "Joyce M.",
    results: { moisture_pct: 10.8, screen_size: 18, defect_count: 4, cup_score: 87, liquorer: "J. Mwangi" },
  });
  cert.approveCertification(as(USERS.joyce), q.id);
  const receipt = wh.issueReceipt(as(USERS.samuel), "KD-0412", { ref: "WR-KE-2026-000412", registryRef: "REG-0412" });
  let listing;
  if (opts.publish) {
    const l = listings.createListing(as(USERS.grace), { lotId: "KD-0412", contractId: "KDCM-COF-ARA-SPOT", bags: 40, reservePrice: 320, validUntil: addDays(store.getConfig().clock, 14) });
    listing = listings.publishListing(as(USERS.ops), l.id);
  }
  return { qualityCertId: q.id, receipt, listing };
}
