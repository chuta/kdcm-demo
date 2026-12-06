import { writeFileSync } from "node:fs";
import { buildSeed } from "./build";
const snap = buildSeed();
writeFileSync(new URL("./seed.json", import.meta.url), JSON.stringify(snap));
const c = snap.collections;
console.log(`seed.json: ${c.trades.length} trades, ${c.lots.length} lots, ${snap.audit.length} audit events, ${c.alerts.length} alerts`);
