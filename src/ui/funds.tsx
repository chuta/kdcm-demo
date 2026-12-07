"use client";
// Withdrawal request (D49): withdraw all or part of the available balance to a registered bank
// account, confirmed with a one-time code from a (simulated) authenticator, then a receipt.
import { useState } from "react";
import { Button, useCommand } from "./client";

const usd = (n: number) => `US$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface Pending { id: string; ref: string; amount: number; fee: number; total: number; bankAccountId: string; code: string }
interface Done { ref: string; amount: number; fee: number; total: number; bankAccountId: string; bankRef?: string; completedAt?: string }

export function WithdrawalFlow({ available, fee, accounts, pending, phoneHint, fx }: {
  fx: number;
  available: number;
  fee: number;
  accounts: { id: string; label: string; currency: string }[];
  pending?: Pending;
  phoneHint: string;
}) {
  const { run, busy } = useCommand();
  const max = Math.max(0, Math.round((available - fee) * 100) / 100);
  const [mode, setMode] = useState<"all" | "partial">("all");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState(accounts[0]?.id ?? "");
  const [open, setOpen] = useState<Pending | undefined>(pending);
  const [code, setCode] = useState("");
  const [done, setDone] = useState<Done | undefined>();
  const dest = (id: string) => accounts.find((a) => a.id === id)?.label ?? id;
  const value = mode === "all" ? max : Number(amount) || 0;
  const isKes = (id: string) => accounts.find((a) => a.id === id)?.currency === "KES";
  const kes = (n: number) => `about KES ${Math.round(n * fx).toLocaleString("en-US")} at the illustrative rate of ${fx}; the bank converts at its rate on the day`;

  if (done) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950" data-testid="wd-success">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-lg text-white" aria-hidden>✓</span>
          <div>
            <div className="text-base font-semibold">Withdrawal successful</div>
            <div className="text-emerald-900/80">{done.ref} · paid to {dest(done.bankAccountId)}</div>
          </div>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-[200px_1fr]">
          <dt className="text-emerald-900/70">Paid to your bank</dt><dd><b data-testid="wd-success-amount">{usd(done.amount)}</b>{isKes(done.bankAccountId) && <span className="text-emerald-900/70"> ({kes(done.amount)})</span>}</dd>
          <dt className="text-emerald-900/70">Withdrawal fee</dt><dd>{usd(done.fee)}</dd>
          <dt className="text-emerald-900/70">Taken from your balance</dt><dd>{usd(done.total)}</dd>
          <dt className="text-emerald-900/70">Bank reference</dt><dd className="font-mono">{done.bankRef ?? "—"}</dd>
          <dt className="text-emerald-900/70">Expected</dt><dd>Same working day (simulated)</dd>
        </dl>
        <button type="button" className="mt-4 rounded-md border border-emerald-300 bg-white px-3 py-1.5 font-medium hover:bg-emerald-100" onClick={() => { setDone(undefined); setAmount(""); setMode("all"); }} data-testid="wd-done">Done</button>
      </div>
    );
  }

  if (open) {
    return (
      <div className="grid gap-4 md:grid-cols-[1fr_260px]" data-testid="wd-2fa">
        <div className="space-y-3 text-sm">
          <div className="rounded-md bg-stone-50 p-3">
            <b>{open.ref}</b>: {usd(open.amount)} to {dest(open.bankAccountId)} · fee {usd(open.fee)} · {usd(open.total)} held until you confirm.
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="wd-code">Enter the 6-digit code from your authenticator</label>
            <input id="wd-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="w-40 font-mono text-lg tracking-widest" data-testid="wd-code" />
          </div>
          <div className="flex gap-2">
            <Button
              kind="primary"
              disabled={busy || code.length !== 6}
              data-testid="wd-confirm"
              onClick={async () => {
                const r = await run("funds.confirmWithdrawal", { id: open.id, code }, "Withdrawal successful.");
                const w = (r.result as { withdrawal?: Done & { status: string } } | undefined)?.withdrawal;
                if (r.ok && w) { setDone(w); setOpen(undefined); setCode(""); }
                else if (/cancelled/.test(r.error ?? "")) { setOpen(undefined); setCode(""); }
                else setCode("");
              }}
            >
              {busy ? "Checking…" : "Confirm withdrawal"}
            </Button>
            <Button kind="danger" disabled={busy} data-testid="wd-cancel" onClick={async () => { const r = await run("funds.cancelWithdrawal", { id: open.id }, `${open.ref} cancelled. The funds are available again.`); if (r.ok) setOpen(undefined); }}>Cancel</Button>
          </div>
          <p className="text-xs text-stone-500">Three wrong codes cancel the request and release the funds.</p>
        </div>
        <div className="rounded-xl border border-stone-300 bg-stone-900 p-4 text-stone-100 shadow-inner">
          <div className="text-[11px] uppercase tracking-wide text-stone-400">Authenticator · simulated</div>
          <div className="mt-1 text-xs text-stone-300">KDCM · {phoneHint}</div>
          <div className="mt-3 font-mono text-3xl tracking-[0.3em]" data-testid="wd-otp">{open.code}</div>
          <p className="mt-3 text-[11px] leading-snug text-stone-400">In the real system this code comes from the member&apos;s authenticator app or SMS. It is shown here for the demo.</p>
        </div>
      </div>
    );
  }

  return (
    <form
      className="space-y-4 text-sm"
      data-testid="wd-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await run("funds.requestWithdrawal", mode === "all" ? { all: true, bankAccountId: account } : { amount: Number(amount), bankAccountId: account }, "Enter the code to confirm the withdrawal.");
        if (r.ok) setOpen(r.result as Pending);
      }}
    >
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Withdrawal type">
        {(["all", "partial"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} data-testid={`wd-${m}`} className={`rounded-full border px-4 py-1.5 font-medium ${mode === m ? "border-emerald-800 bg-emerald-800 text-white" : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50"}`}>
            {m === "all" ? "Withdraw all" : "Partial withdrawal"}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="wd-amount">Amount to receive (US$)</label>
          <input id="wd-amount" type="number" min="0.01" step="0.01" max={max} value={mode === "all" ? max.toFixed(2) : amount} readOnly={mode === "all"} onChange={(e) => setAmount(e.target.value)} className={`w-40 ${mode === "all" ? "bg-stone-100" : ""}`} data-testid="wd-amount" required />
        </div>
        <div className="flex min-w-64 flex-col gap-1">
          <label htmlFor="wd-account">To your registered bank account</label>
          <select id="wd-account" value={account} onChange={(e) => setAccount(e.target.value)} data-testid="wd-account" required>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </div>
        <Button kind="primary" disabled={busy || accounts.length === 0 || !(value > 0)} data-testid="wd-continue">{busy ? "Working…" : "Continue"}</Button>
      </div>
      <p className="text-xs text-stone-600" data-testid="wd-summary">
        Available {usd(available)} · fee {usd(fee)} · you can withdraw up to {usd(max)}.
        {value > 0 && <> You receive <b>{usd(value)}</b>{isKes(account) && <> ({kes(value)})</>}; <b>{usd(value + fee)}</b> is taken from your balance.</>}
        {" "}Funds held for bids and trades stay in the account.
      </p>
    </form>
  );
}
