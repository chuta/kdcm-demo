"use client";
import { useState } from "react";
import { Button, sendCommand } from "./client";

type Check = { ref: string; exists: boolean; lotId?: string; grade?: string; bags?: number; warehouse?: string; status?: string; pledged?: boolean; offered?: boolean };

/** D53: any approved lender confirms a receipt by number. It learns nothing about the holder or other lenders. */
export function ReceiptCheck() {
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Check | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap items-end gap-2"
        data-testid="receipt-check"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const r = await sendCommand("receipt.check", { ref });
          setBusy(false);
          if (r.ok) { setRes(r.result as Check); setErr(null); } else { setErr(r.error ?? "Refused."); setRes(null); }
        }}
      >
        <div className="flex flex-col gap-1"><label htmlFor="check-ref">Receipt number</label><input id="check-ref" name="ref" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="WR-KE-2026-000431" className="w-60 font-mono" required /></div>
        <Button kind="primary" disabled={busy} data-testid="receipt-check-submit">{busy ? "Checking…" : "Check receipt"}</Button>
      </form>
      {err && <p className="text-sm text-rose-700">{err}</p>}
      {res && (
        <div data-testid="check-result" className={`rounded-md border px-3 py-2 text-sm ${!res.exists ? "border-rose-200 bg-rose-50" : res.pledged ? "border-violet-200 bg-violet-50" : "border-emerald-200 bg-emerald-50"}`}>
          {!res.exists ? <p><b className="font-mono">{res.ref}</b>: no such receipt in the registry.</p> : (
            <p>
              <b className="font-mono">{res.ref}</b>: {res.status === "valid" ? "valid" : res.status}, lot {res.lotId}, grade {res.grade}, {res.bags} bags at {res.warehouse}.{" "}
              <b data-testid="check-pledged">{res.pledged ? "Already pledged." : res.offered ? "Not pledged; offered for pledge." : "Not pledged."}</b>
            </p>
          )}
          <p className="mt-1 text-xs text-stone-500">The holder and any other lender are not shown. Your check is recorded in the audit log.</p>
        </div>
      )}
    </div>
  );
}
