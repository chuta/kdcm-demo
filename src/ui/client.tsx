"use client";
// Interactive pieces. They send commands to the server; all rules are enforced there.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";

type Toast = { id: number; kind: "ok" | "error"; text: string; detail?: string[] };

function toast(t: Omit<Toast, "id">) {
  window.dispatchEvent(new CustomEvent("kdcm-toast", { detail: t }));
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const t = { ...(e as CustomEvent).detail, id: ++n } as Toast;
      setItems((x) => [...x, t]);
      setTimeout(() => setItems((x) => x.filter((y) => y.id !== t.id)), t.kind === "error" ? 9000 : 3500);
    };
    window.addEventListener("kdcm-toast", on);
    return () => window.removeEventListener("kdcm-toast", on);
  }, []);
  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-[420px] flex-col gap-2" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} data-testid={t.kind === "error" ? "toast-error" : "toast-ok"} className={`rounded-lg border px-4 py-3 text-sm shadow-lg ${t.kind === "error" ? "border-rose-300 bg-rose-50 text-rose-900" : "border-emerald-300 bg-emerald-50 text-emerald-900"}`}>
          <div className="font-medium">{t.kind === "error" ? "Refused" : "Done"}</div>
          <div>{t.text}</div>
          {t.detail && t.detail.length > 1 && (
            <ul className="mt-1 list-disc pl-5 text-xs">
              {t.detail.slice(1).map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

export async function sendCommand(name: string, args: Record<string, unknown> = {}) {
  const res = await fetch("/api/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, args }) });
  return (await res.json()) as { ok: boolean; result?: unknown; error?: string; problems?: string[] };
}

export function useCommand() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState(false);
  const run = async (name: string, args: Record<string, unknown>, success?: string | ((r: unknown) => string)) => {
    setBusy(true);
    try {
      const r = await sendCommand(name, args);
      if (r.ok) toast({ kind: "ok", text: typeof success === "function" ? success(r.result) : success ?? "Saved." });
      else toast({ kind: "error", text: r.error ?? "Refused.", detail: r.problems });
      start(() => router.refresh());
      return r;
    } finally {
      setBusy(false);
    }
  };
  return { run, busy: busy || pending };
}

const BTN = {
  primary: "bg-emerald-800 text-white hover:bg-emerald-900 border-emerald-900",
  secondary: "bg-white text-stone-800 hover:bg-stone-50 border-stone-300",
  danger: "bg-white text-rose-800 hover:bg-rose-50 border-rose-300",
};

export function Button({ children, kind = "secondary", ...rest }: { children: ReactNode; kind?: keyof typeof BTN } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-sm font-medium shadow-xs transition disabled:cursor-wait disabled:opacity-60 ${BTN[kind]} ${rest.className ?? ""}`}>
      {children}
    </button>
  );
}

/** One-click command. With `ask`, shows a small inline input (e.g. a reason) first. */
export function ActionButton({ cmd, args = {}, label, kind = "secondary", success, ask, askArg = "reason", confirm, testId }: {
  cmd: string; args?: Record<string, unknown>; label: string; kind?: keyof typeof BTN; success?: string; ask?: string; askArg?: string; confirm?: string; testId?: string;
}) {
  const { run, busy } = useCommand();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (ask && open) {
    return (
      <form className="flex items-center gap-1.5" onSubmit={async (e) => { e.preventDefault(); const r = await run(cmd, { ...args, [askArg]: text }, success); if (r.ok) { setOpen(false); setText(""); } }}>
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={ask} className="w-64" data-testid={testId ? `${testId}-input` : undefined} />
        <Button kind={kind} disabled={busy} data-testid={testId ? `${testId}-submit` : undefined}>{busy ? "Working…" : label}</Button>
        <Button type="button" onClick={() => setOpen(false)}>Cancel</Button>
      </form>
    );
  }
  return (
    <Button
      kind={kind}
      disabled={busy}
      data-testid={testId}
      onClick={() => {
        if (ask) return setOpen(true);
        if (confirm && !window.confirm(confirm)) return;
        run(cmd, args, success);
      }}
    >
      {busy ? "Working…" : label}
    </Button>
  );
}

export type Field =
  | { name: string; label: string; type?: "text" | "number" | "date" | "datetime-local"; placeholder?: string; step?: string; defaultValue?: string | number; required?: boolean; width?: string; hint?: string }
  | { name: string; label: string; type: "select"; options: { value: string; label: string }[]; defaultValue?: string; required?: boolean; width?: string; hint?: string }
  | { name: string; label: string; type: "textarea"; placeholder?: string; defaultValue?: string; required?: boolean; width?: string; hint?: string };

/** A form that sends one command. `build` maps form values to command args. */
/** Declarative value shaping (functions cannot cross from server to client components). */
function shape(v: Record<string, string>, numbers: string[], endOfDay: string[], wrapIn?: string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...v };
  for (const k of numbers) if (k in out && out[k] !== "") out[k] = Number(out[k]);
  for (const k of endOfDay) if (out[k]) out[k] = new Date(`${out[k]}T23:59:59+03:00`).toISOString();
  return wrapIn ? { [wrapIn]: out } : out;
}

export function CommandForm({ cmd, fields, submit, base = {}, numbers = [], endOfDay = [], wrapIn, success, testId, inline }: {
  cmd: string; fields: Field[]; submit: string; base?: Record<string, unknown>; numbers?: string[]; endOfDay?: string[]; wrapIn?: string; success?: string; testId?: string; inline?: boolean;
}) {
  const { run, busy } = useCommand();
  return (
    <form
      data-testid={testId}
      className={inline ? "flex flex-wrap items-end gap-3" : "grid grid-cols-2 gap-3"}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const v = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
        const r = await run(cmd, { ...base, ...shape(v, numbers, endOfDay, wrapIn) }, success);
        if (r.ok && !inline) form.reset();
      }}
    >
      {fields.map((f) => (
        <div key={f.name} className={`flex flex-col gap-1 ${f.type === "textarea" ? "col-span-2" : ""}`} style={f.width ? { width: f.width } : undefined}>
          <label htmlFor={`${testId ?? cmd}-${f.name}`}>{f.label}</label>
          {f.type === "select" ? (
            <select id={`${testId ?? cmd}-${f.name}`} name={f.name} defaultValue={f.defaultValue} required={f.required}>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          ) : f.type === "textarea" ? (
            <textarea id={`${testId ?? cmd}-${f.name}`} name={f.name} defaultValue={f.defaultValue} placeholder={f.placeholder} required={f.required} rows={2} />
          ) : (
            <input id={`${testId ?? cmd}-${f.name}`} name={f.name} type={f.type ?? "text"} step={f.step ?? (f.type === "number" ? "any" : undefined)} defaultValue={f.defaultValue} placeholder={f.placeholder} required={f.required} />
          )}
          {f.hint && <span className="text-[11px] text-stone-500">{f.hint}</span>}
        </div>
      ))}
      <div className={inline ? "" : "col-span-2"}>
        <Button kind="primary" disabled={busy} data-testid={testId ? `${testId}-submit` : undefined}>{busy ? "Working…" : submit}</Button>
      </div>
    </form>
  );
}

export function UserPicker({ users, current }: { users: { id: string; name: string; org: string; role: string; group: string }[]; current?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const groups = [...new Set(users.map((u) => u.group))];
  return (
    <select
      data-testid="user-picker"
      aria-label="Demo user"
      value={current ?? ""}
      disabled={pending}
      className="max-w-[340px] !border-stone-600 !bg-stone-800 !text-stone-50"
      onChange={async (e) => {
        const res = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: e.target.value }) });
        const { role } = await res.json();
        start(() => {
          router.push(ROLE_HOME[role] ?? "/");
          router.refresh();
        });
      }}
    >
      <option value="" disabled>Choose a demo user…</option>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {users.filter((u) => u.group === g).map((u) => (
            <option key={u.id} value={u.id}>{u.role}: {u.org} ({u.name})</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export const ROLE_HOME: Record<string, string> = {
  cooperative: "/cooperative", warehouse: "/warehouse", certifier: "/certification", buyer: "/buyer", broker: "/broker",
  bank: "/bank", admin: "/admin", compliance: "/compliance", lender: "/lender", public: "/market",
};

export function ResetButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      data-testid="reset"
      disabled={busy}
      className="rounded-md border border-stone-600 px-2.5 py-1 text-xs font-medium text-stone-200 hover:bg-stone-700 disabled:opacity-50"
      onClick={async () => {
        if (!window.confirm("Reset the demo to its starting state? Everything done since the last reset is discarded.")) return;
        setBusy(true);
        const r = await sendCommand("demo.reset");
        setBusy(false);
        toast({ kind: "ok", text: `Demo reset in ${(r.result as { ms: number }).ms} ms.` });
        router.refresh();
      }}
    >
      {busy ? "Resetting…" : "Reset demo"}
    </button>
  );
}
