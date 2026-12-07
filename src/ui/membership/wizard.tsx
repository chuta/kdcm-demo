"use client";
// Membership application wizard. Demo only: the application lives in this component's state and
// is never stored or sent. Validation runs per step; checks on submit are simulated.
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  APPLICATION_FEE_KES, COMMON_FIELDS, MEMBER_TYPES, PROCESSING_DAYS, SAMPLE_BANKING, kes, memberType,
  type Check, type Field, type MemberType, type Owner, type Person, type PlatformUser,
} from "./config";

type Values = Record<string, string | string[]>;
type FileInfo = { name: string; size: number };
type Banking = typeof SAMPLE_BANKING;
interface App {
  values: Values;
  contact: Person & { phone: string };
  signatories: Person[];
  owners: Owner[];
  users: PlatformUser[];
  banking: Banking;
  docs: Record<string, FileInfo>;
  decl: Record<string, boolean>;
  signer: string;
}
type Errors = Record<string, string>;
type StepId = "type" | "organization" | "people" | "banking" | "documents" | "declarations" | "review";

const EMPTY_PERSON: Person = { name: "", position: "", idNumber: "", email: "" };
const blank = (): App => ({
  values: {},
  contact: { ...EMPTY_PERSON, phone: "" },
  signatories: [{ ...EMPTY_PERSON }, { ...EMPTY_PERSON }],
  owners: [{ name: "", nationality: "Kenyan", share: "" }],
  users: [{ name: "", email: "", role: "" }],
  banking: { bank: "", branch: "", accountName: "", accountNo: "", currency: "KES" },
  docs: {},
  decl: {},
  signer: "",
});

const STEP_TITLES: Record<StepId, string> = {
  type: "Membership type",
  organization: "Organization",
  people: "People",
  banking: "Settlement account",
  documents: "Documents",
  declarations: "Declarations",
  review: "Review and submit",
};

// ---------------------------------------------------------------- validation

const CHECKS: Record<Check, [(v: string) => boolean, string]> = {
  kraPin: [(v) => /^[AP]\d{9}[A-Z]$/i.test(v.trim()), "Enter a KRA PIN: a letter, 9 digits and a letter, e.g. P051234567X."],
  email: [(v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), "Enter an email address, e.g. name@example.org."],
  phone: [(v) => /^(\+254|0)[17]\d{8}$/.test(v.replace(/[\s-]/g, "")), "Enter a Kenyan phone number, e.g. +254 712 345 678."],
  idNumber: [(v) => /^[A-Z0-9]{6,9}$/i.test(v.trim()), "Enter a national ID (7–8 digits) or passport number."],
  positive: [(v) => Number(v) > 0, "Enter a number greater than zero."],
  swift: [(v) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(v.trim().toUpperCase()), "Enter an 8 or 11 character SWIFT/BIC code."],
  year: [(v) => Number(v) >= 1900 && Number(v) <= 2026 && Number.isInteger(Number(v)), "Enter a year between 1900 and 2026."],
};

function fieldError(f: Field, v: string | string[] | undefined): string | undefined {
  const empty = v === undefined || (Array.isArray(v) ? v.length === 0 : v.trim() === "");
  if (empty) return f.required ? (f.type === "multi" ? "Choose at least one." : "Required.") : undefined;
  if (f.check && typeof v === "string") {
    const [ok, msg] = CHECKS[f.check];
    if (!ok(v)) return msg;
  }
}

function personErrors(prefix: string, p: Partial<Person> & { phone?: string }, withPhone = false): Errors {
  const e: Errors = {};
  if (!p.name?.trim()) e[`${prefix}.name`] = "Required.";
  if (!p.position?.trim()) e[`${prefix}.position`] = "Required.";
  if (!p.idNumber?.trim()) e[`${prefix}.idNumber`] = "Required.";
  else if (!CHECKS.idNumber[0](p.idNumber)) e[`${prefix}.idNumber`] = CHECKS.idNumber[1];
  if (!p.email?.trim()) e[`${prefix}.email`] = "Required.";
  else if (!CHECKS.email[0](p.email)) e[`${prefix}.email`] = CHECKS.email[1];
  if (withPhone) {
    if (!p.phone?.trim()) e[`${prefix}.phone`] = "Required.";
    else if (!CHECKS.phone[0](p.phone)) e[`${prefix}.phone`] = CHECKS.phone[1];
  }
  return e;
}

const ALLOWED_FILE = /\.(pdf|jpe?g|png)$/i;
const MAX_FILE = 10 * 1024 * 1024;

function validate(step: StepId, t: MemberType | undefined, a: App): Errors {
  const e: Errors = {};
  if (step === "type") {
    if (!t) e.type = "Choose a membership type.";
    return e;
  }
  if (!t) return e;
  if (step === "organization") {
    for (const f of [...COMMON_FIELDS, ...t.fields]) {
      const err = fieldError(f.key === "entityType" ? { ...f, options: t.entityTypes } : f, a.values[f.key]);
      if (err) e[f.key] = err;
    }
    if (t.netWorthKes && !e.netWorth && Number(a.values.netWorth) < t.netWorthKes) {
      e.netWorth = `Below the minimum net worth of ${kes(t.netWorthKes)} for a ${t.name.toLowerCase()} (illustrative).`;
    }
  }
  if (step === "people") {
    Object.assign(e, personErrors("contact", a.contact, true));
    const filled = a.signatories.filter((s) => s.name.trim());
    if (filled.length < 2) e.signatories = "At least two authorized signatories are needed, so no single person can act alone.";
    a.signatories.forEach((s, i) => { if (s.name.trim() || i < 2) Object.assign(e, personErrors(`signatories.${i}`, s)); });
    const total = a.owners.reduce((n, o) => n + (Number(o.share) || 0), 0);
    a.owners.forEach((o, i) => {
      if (!o.name.trim()) e[`owners.${i}.name`] = "Required.";
      if (!o.nationality.trim()) e[`owners.${i}.nationality`] = "Required.";
      if (!(Number(o.share) > 0 && Number(o.share) <= 100)) e[`owners.${i}.share`] = "Between 0 and 100.";
    });
    if (Math.abs(total - 100) > 0.01) e.owners = `Ownership must add up to 100%. It adds up to ${total}%.`;
    if (!a.users.length) e.users = "Add at least one user.";
    a.users.forEach((u, i) => {
      if (!u.name.trim()) e[`users.${i}.name`] = "Required.";
      if (!CHECKS.email[0](u.email)) e[`users.${i}.email`] = CHECKS.email[1];
      if (!u.role) e[`users.${i}.role`] = "Choose a role.";
    });
  }
  if (step === "banking") {
    const b = a.banking;
    if (!b.bank.trim()) e["banking.bank"] = "Required.";
    if (!b.branch.trim()) e["banking.branch"] = "Required.";
    if (!b.accountName.trim()) e["banking.accountName"] = "Required.";
    else if (b.accountName.trim().toLowerCase() !== String(a.values.legalName ?? "").trim().toLowerCase())
      e["banking.accountName"] = "The account must be in the organization's registered name.";
    if (!/^\d{6,16}$/.test(b.accountNo.replace(/\s/g, ""))) e["banking.accountNo"] = "Enter an account number of 6 to 16 digits.";
  }
  if (step === "documents") {
    for (const d of t.docs) {
      const f = a.docs[d.id];
      if (!f) { if (d.required) e[`docs.${d.id}`] = "Required."; continue; }
      if (!ALLOWED_FILE.test(f.name)) e[`docs.${d.id}`] = "Use a PDF, JPG or PNG file.";
      else if (f.size > MAX_FILE) e[`docs.${d.id}`] = "The file is larger than 10 MB.";
    }
  }
  if (step === "declarations") {
    for (const d of declarations(t)) if (!a.decl[d.id]) e[`decl.${d.id}`] = "Required.";
    if (!a.signer) e.signer = "Choose who is signing.";
  }
  return e;
}

function declarations(t: MemberType) {
  const list = [
    { id: "accurate", text: "The information in this application is true and complete, and we will tell KDCM promptly of any change." },
    { id: "rules", text: "We have read and agree to follow the KDCM Rules, including the obligations of members and the disciplinary procedure." },
    { id: "checks", text: "We consent to KDCM checking this information with registries, regulators and screening services, and to it processing personal data under the Data Protection Act, 2019." },
  ];
  if (t.trades) list.push({ id: "risk", text: "We have received and understood the KDCM risk disclosure statement, and we understand that prices can fall as well as rise." });
  const specific: Record<string, string> = {
    broker: "Client money and coffee will be kept separate from our own, under a signed member–client agreement for every client.",
    warehouse: "We will release coffee only on the exchange's instruction once a trade has settled, and will report stock levels when asked.",
    certifier: "We will not certify any lot in which we, our staff or their families have an interest.",
    bank: "Client funds will be held in segregated accounts and never used for the bank's own purposes.",
  };
  if (specific[t.id]) list.push({ id: "specific", text: specific[t.id] });
  list.push({ id: "fees", text: `We will pay the application fee of ${kes(APPLICATION_FEE_KES)} now, and the admission fee of ${kes(t.fees.admission)} if approved.` });
  return list;
}

// ---------------------------------------------------------------- sample data

function stepsFor(t: MemberType | undefined): StepId[] {
  return ["type", "organization", "people", ...(t?.id === "bank" ? [] : (["banking"] as StepId[])), "documents", "declarations", "review"];
}

/** A complete, valid application for the type's demo persona (D47). Declarations are ticked too. */
function sampleApp(t: MemberType): App {
  const s = t.persona.sample;
  return {
    values: { ...s.values },
    contact: { ...s.contact },
    signatories: s.signatories.map((p) => ({ ...p })),
    owners: s.owners.map((o) => ({ ...o })),
    users: s.users.map((u) => ({ ...u })),
    banking: { ...SAMPLE_BANKING, accountName: String(s.values.legalName) },
    docs: Object.fromEntries(t.docs.filter((d) => d.required).map((d) => [d.id, sampleFile(t, d.id)])),
    decl: Object.fromEntries(declarations(t).map((d) => [d.id, true])),
    signer: s.signatories[0]?.name ?? "",
  };
}

// ---------------------------------------------------------------- the wizard

export function ApplyWizard({ initialType, initialPrefill, dates }: { initialType?: string; initialPrefill?: boolean; dates: { today: string; review: string; decision: string } }) {
  const initial = memberType(initialType);
  const startPrefilled = !!initial && !!initialPrefill;
  const [typeId, setTypeId] = useState<string | undefined>(initial?.id);
  const [app, setApp] = useState<App>(() => (startPrefilled ? sampleApp(initial!) : blank()));
  const [prefilled, setPrefilled] = useState(startPrefilled);
  const [stepIx, setStepIx] = useState(initial ? 1 : 0);
  const [reached, setReached] = useState(startPrefilled ? stepsFor(initial).length - 1 : initial ? 1 : 0);
  const [tried, setTried] = useState(false);
  const [phase, setPhase] = useState<"form" | "checking" | "done">("form");
  const [reference, setReference] = useState("");
  const t = memberType(typeId);
  const steps: StepId[] = useMemo(() => stepsFor(t), [t]);
  const step = steps[stepIx];
  const errors = useMemo(() => validate(step, t, app), [step, t, app]);
  const shown = tried ? errors : {};

  const set = (patch: Partial<App>) => setApp((a) => ({ ...a, ...patch }));
  const setValue = (k: string, v: string | string[]) => setApp((a) => ({ ...a, values: { ...a.values, [k]: v } }));

  const go = (ix: number) => {
    setStepIx(ix);
    setTried(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const next = () => {
    if (Object.keys(errors).length) { setTried(true); return; }
    const ix = stepIx + 1;
    setReached((r) => Math.max(r, ix));
    go(ix);
  };
  const chooseType = (id: string) => {
    if (id === typeId) return;
    setTypeId(id);
    // Keep what applies to every type; drop what was specific to the old one.
    setApp((a) => ({ ...a, values: Object.fromEntries(Object.entries(a.values).filter(([k]) => COMMON_FIELDS.some((f) => f.key === k))), docs: {}, decl: {}, users: a.users.map((u) => ({ ...u, role: "" })) }));
    setReached(0);
    setPrefilled(false);
  };
  /** Fill every step with the persona's sample. The presenter then just presses Continue. */
  const prefill = (id = typeId) => {
    const m = memberType(id);
    if (!m) return;
    setTypeId(m.id);
    setApp(sampleApp(m));
    setPrefilled(true);
    setReached(stepsFor(m).length - 1);
    setTried(false);
    if (stepIx === 0) go(1);
  };
  const clearPrefill = () => {
    setApp(blank());
    setPrefilled(false);
    setReached(1);
    go(1);
  };
  const submit = () => {
    setReference(`KDCM-APP-2026-${String(Math.floor(100000 + Math.random() * 900000))}`);
    setPhase("checking");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (phase !== "form" && t) {
    return <Outcome t={t} app={app} phase={phase} reference={reference} dates={dates} onChecked={() => setPhase("done")} />;
  }

  return (
    <main className="mx-auto grid max-w-[1320px] gap-8 px-6 py-10 lg:grid-cols-[260px_1fr] lg:px-10">
      {/* Steps */}
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <p className="text-sm font-semibold text-emerald-800">Membership application</p>
        <p className="mt-1 text-xs text-stone-500">{t ? `${t.name} (${t.code})` : "Choose a membership type to begin"}</p>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-stone-200 lg:hidden">
          <div className="h-full bg-emerald-700 transition-all" style={{ width: `${((stepIx + 1) / steps.length) * 100}%` }} />
        </div>
        <ol className="mt-5 hidden space-y-1 lg:block">
          {steps.map((s, i) => {
            const done = i < stepIx || (i <= reached && i !== stepIx);
            const can = i <= reached;
            return (
              <li key={s}>
                <button
                  type="button"
                  disabled={!can}
                  onClick={() => go(i)}
                  data-testid={`step-${s}`}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${i === stepIx ? "bg-white font-semibold shadow-sm ring-1 ring-stone-200" : can ? "text-stone-700 hover:bg-white" : "text-stone-400"}`}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${i === stepIx ? "bg-emerald-800 text-white" : done ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-500"}`}>
                    {done && i !== stepIx ? "✓" : i + 1}
                  </span>
                  {STEP_TITLES[s]}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-6 rounded-xl border border-dashed border-violet-300 bg-violet-50 p-4 text-xs leading-relaxed text-violet-900">
          <b>Demonstration.</b> Nothing you enter is stored or sent: the application lives in this browser tab only, and checks are simulated.
        </div>
      </aside>

      {/* Current step */}
      <section className="min-w-0">
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Step {stepIx + 1} of {steps.length}</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">{STEP_TITLES[step]}</h1>
            </div>
            {t && step !== "type" && !prefilled && (
              <button type="button" onClick={() => prefill()} data-testid="wizard-prefill" title={`Fill every step with sample data for ${t.persona.user}`} className="inline-flex items-center gap-2 rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-violet-800">
                <Sparkle /> Prefill form
              </button>
            )}
          </div>
          {t && prefilled && (
            <div data-testid="prefill-banner" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm text-violet-900">
              <Sparkle />
              <span className="min-w-0 flex-1">
                <b>Prefilled with sample data</b> for {t.persona.user}, {t.persona.title}. Every check still runs: change a field to see a refusal.
              </span>
              <button type="button" onClick={clearPrefill} data-testid="prefill-clear" className="font-medium text-violet-800 underline underline-offset-2 hover:text-violet-950">Clear</button>
            </div>
          )}
          {tried && Object.keys(errors).length > 0 && (
            <div role="alert" data-testid="wizard-errors" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
              Please fix {Object.keys(errors).length === 1 ? "the highlighted item" : `the ${Object.keys(errors).length} highlighted items`} to continue.
            </div>
          )}
          <div className="mt-6">
            {step === "type" && <TypeStep typeId={typeId} onChoose={chooseType} onPrefill={prefill} error={shown.type} />}
            {step === "organization" && t && <OrganizationStep t={t} values={app.values} setValue={setValue} errors={shown} />}
            {step === "people" && t && <PeopleStep t={t} app={app} set={set} errors={shown} />}
            {step === "banking" && t && <BankingStep t={t} banking={app.banking} legalName={String(app.values.legalName ?? "")} set={(b) => set({ banking: b })} errors={shown} />}
            {step === "documents" && t && <DocumentsStep t={t} docs={app.docs} set={(docs) => set({ docs })} errors={shown} />}
            {step === "declarations" && t && <DeclarationsStep t={t} app={app} set={set} errors={shown} today={dates.today} prefilled={prefilled} />}
            {step === "review" && t && <ReviewStep t={t} app={app} steps={steps} go={go} />}
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3">
          {stepIx > 0 && (
            <button type="button" onClick={() => go(stepIx - 1)} data-testid="wizard-back" className="rounded-full border border-stone-300 bg-white px-5 py-2.5 text-sm font-medium hover:bg-stone-50">
              Back
            </button>
          )}
          {step === "review" ? (
            <button type="button" onClick={submit} data-testid="wizard-submit" className="ml-auto rounded-full bg-emerald-800 px-7 py-3 text-sm font-semibold text-white hover:bg-emerald-900">
              Submit application
            </button>
          ) : (
            <button type="button" onClick={next} data-testid="wizard-continue" className="ml-auto rounded-full bg-emerald-800 px-7 py-3 text-sm font-semibold text-white hover:bg-emerald-900">
              Continue
            </button>
          )}
        </div>
      </section>
    </main>
  );
}

function sampleFile(t: MemberType, docId: string): FileInfo {
  const org = String(t.persona.sample.values.legalName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");
  return { name: `${org}-${docId.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}.pdf`, size: 180_000 + docId.length * 23_000 };
}

// ---------------------------------------------------------------- steps

function TypeStep({ typeId, onChoose, onPrefill, error }: { typeId?: string; onChoose: (id: string) => void; onPrefill: (id: string) => void; error?: string }) {
  return (
    <div>
      <p className="text-sm text-stone-600">Choose the membership that matches what your organization does. You can change it before you submit. For the demo, <b>Prefill</b> fills the whole application as that type&apos;s sample member.</p>
      <div className="mt-5 grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Membership type">
        {MEMBER_TYPES.map((m) => {
          const on = m.id === typeId;
          return (
            <div key={m.id} className={`flex flex-col rounded-xl border transition ${on ? "border-emerald-700 bg-emerald-50 ring-2 ring-emerald-700/20" : "border-stone-200 hover:border-stone-300 hover:bg-stone-50"}`}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChoose(m.id)}
                data-testid={`type-option-${m.id}`}
                className="flex-1 p-4 pb-2 text-left"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{m.name}</span>
                  <span className="font-mono text-xs text-stone-500">{m.code}</span>
                </span>
                <span className="mt-1 block text-sm text-stone-600">{m.who}</span>
                <span className="mt-2 block text-xs text-stone-500">Admission {kes(m.fees.admission)} · annual {kes(m.fees.annual)}</span>
              </button>
              <div className="border-t border-stone-200/70 px-4 py-2">
                <button type="button" onClick={() => onPrefill(m.id)} data-testid={`type-prefill-${m.id}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:text-violet-900">
                  <Sparkle /> Prefill as {m.persona.user}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {error && <Err>{error}</Err>}
    </div>
  );
}

function Sparkle() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="currentColor" aria-hidden>
      <path d="M10 1.5l1.7 4.6 4.8 1.4-4.8 1.6L10 13.7 8.3 9.1 3.5 7.5l4.8-1.4L10 1.5zM15.5 12l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z" />
    </svg>
  );
}

function OrganizationStep({ t, values, setValue, errors }: { t: MemberType; values: Values; setValue: (k: string, v: string | string[]) => void; errors: Errors }) {
  const common = COMMON_FIELDS.map((f) => (f.key === "entityType" ? { ...f, options: t.entityTypes } : f));
  return (
    <div className="space-y-8">
      <Group title="Registration">
        <div className="grid gap-4 sm:grid-cols-2">
          {common.map((f) => <FieldInput key={f.key} f={f} value={values[f.key]} onChange={(v) => setValue(f.key, v)} error={errors[f.key]} />)}
        </div>
      </Group>
      <Group title={`About your ${t.name.toLowerCase()} business`}>
        <div className="grid gap-4 sm:grid-cols-2">
          {t.fields.map((f) => <FieldInput key={f.key} f={f} value={values[f.key]} onChange={(v) => setValue(f.key, v)} error={errors[f.key]} />)}
        </div>
      </Group>
    </div>
  );
}

function PeopleStep({ t, app, set, errors }: { t: MemberType; app: App; set: (p: Partial<App>) => void; errors: Errors }) {
  const c = app.contact;
  const setC = (k: keyof App["contact"], v: string) => set({ contact: { ...c, [k]: v } });
  return (
    <div className="space-y-8">
      <Group title="Main contact" text="Who KDCM contacts about this application.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Full name" value={c.name} onChange={(v) => setC("name", v)} error={errors["contact.name"]} testId="contact-name" />
          <Input label="Position" value={c.position} onChange={(v) => setC("position", v)} error={errors["contact.position"]} />
          <Input label="National ID or passport number" value={c.idNumber} onChange={(v) => setC("idNumber", v)} error={errors["contact.idNumber"]} />
          <Input label="Email" type="email" value={c.email} onChange={(v) => setC("email", v)} error={errors["contact.email"]} />
          <Input label="Mobile phone" type="tel" value={c.phone} onChange={(v) => setC("phone", v)} error={errors["contact.phone"]} placeholder="+254 712 345 678" />
        </div>
      </Group>
      <Group title="Authorized signatories" text="People who may sign for the organization on the exchange. At least two.">
        <Rows
          rows={app.signatories}
          onChange={(signatories) => set({ signatories })}
          blank={{ ...EMPTY_PERSON }}
          min={2}
          add="Add a signatory"
          errors={errors}
          prefix="signatories"
          cols={[["name", "Full name"], ["position", "Position"], ["idNumber", "ID or passport no."], ["email", "Email"]]}
        />
        {errors.signatories && <Err>{errors.signatories}</Err>}
      </Group>
      <Group title="Owners" text={t.id === "producer" ? "For a cooperative society, its members own it: one line is enough." : "Everyone who owns 10% or more, and the rest as a group. Shares must add up to 100%."}>
        <Rows
          rows={app.owners}
          onChange={(owners) => set({ owners })}
          blank={{ name: "", nationality: "Kenyan", share: "" }}
          min={1}
          add="Add an owner"
          errors={errors}
          prefix="owners"
          cols={[["name", "Name"], ["nationality", "Nationality"], ["share", "Share %"]]}
        />
        {errors.owners && <Err>{errors.owners}</Err>}
      </Group>
      <Group title="Platform users" text="Who needs a log-in to KDCM, and what they will do.">
        <Rows
          rows={app.users}
          onChange={(users) => set({ users })}
          blank={{ name: "", email: "", role: "" }}
          min={1}
          add="Add a user"
          errors={errors}
          prefix="users"
          cols={[["name", "Full name"], ["email", "Email"], ["role", "Role", t.userRoles]]}
        />
        {errors.users && <Err>{errors.users}</Err>}
      </Group>
    </div>
  );
}

function BankingStep({ t, banking: b, legalName, set, errors }: { t: MemberType; banking: Banking; legalName: string; set: (b: Banking) => void; errors: Errors }) {
  const up = (k: keyof Banking, v: string) => set({ ...b, [k]: v });
  return (
    <div className="space-y-5">
      <p className="text-sm text-stone-600">
        {t.trades
          ? "Trades settle through an approved settlement bank. Your funds are held in a segregated client account there, and payouts are made to it."
          : "The account KDCM uses for fees and any refunds."}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        {t.trades ? (
          <Select label="Settlement bank" value={b.bank} onChange={(v) => up("bank", v)} options={["Highlands Settlement Bank (simulated)"]} error={errors["banking.bank"]} />
        ) : (
          <Input label="Bank" value={b.bank} onChange={(v) => up("bank", v)} error={errors["banking.bank"]} />
        )}
        <Input label="Branch" value={b.branch} onChange={(v) => up("branch", v)} error={errors["banking.branch"]} />
        <Input label="Account name" value={b.accountName} onChange={(v) => up("accountName", v)} error={errors["banking.accountName"]} hint={legalName ? `Must match: ${legalName}` : undefined} />
        <Input label="Account number" value={b.accountNo} onChange={(v) => up("accountNo", v)} error={errors["banking.accountNo"]} />
        <Select label="Currency" value={b.currency} onChange={(v) => up("currency", v)} options={["KES", "USD"]} />
      </div>
      {t.trades && <p className="text-xs text-stone-500">Coffee trades are priced in US$. Payouts to producers are converted and paid in KES.</p>}
    </div>
  );
}

function DocumentsStep({ t, docs, set, errors }: { t: MemberType; docs: Record<string, FileInfo>; set: (d: Record<string, FileInfo>) => void; errors: Errors }) {
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600">PDF, JPG or PNG, up to 10 MB each. Files stay in this browser tab: nothing is uploaded.</p>
        <button type="button" onClick={() => set(Object.fromEntries(t.docs.filter((d) => d.required).map((d) => [d.id, docs[d.id] ?? sampleFile(t, d.id)])))} className="text-sm font-medium text-violet-700 hover:underline" data-testid="docs-sample">
          Attach sample files
        </button>
      </div>
      <ul className="mt-5 divide-y divide-stone-100 rounded-xl border border-stone-200">
        {t.docs.map((d) => {
          const f = docs[d.id];
          const err = errors[`docs.${d.id}`];
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-testid={`doc-${d.id}`}>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{d.label} {!d.required && <span className="font-normal text-stone-500">(optional)</span>}</p>
                {d.hint && <p className="text-xs text-stone-500">{d.hint}</p>}
                {f && <p className="mt-0.5 truncate text-xs text-emerald-800">{f.name} · {(f.size / 1024).toFixed(0)} KB</p>}
                {err && <p className="mt-0.5 text-xs text-rose-700">{err}</p>}
              </div>
              <label className="cursor-pointer rounded-full border border-stone-300 bg-white px-4 py-1.5 text-sm font-medium !text-stone-800 hover:bg-stone-50">
                {f ? "Replace" : "Choose file"}
                <input
                  type="file"
                  className="sr-only"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) set({ ...docs, [d.id]: { name: file.name, size: file.size } });
                    e.target.value = "";
                  }}
                />
              </label>
              {f && (
                <button type="button" onClick={() => { const n = { ...docs }; delete n[d.id]; set(n); }} className="text-sm text-stone-500 hover:text-rose-700">
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function DeclarationsStep({ t, app, set, errors, today, prefilled }: { t: MemberType; app: App; set: (p: Partial<App>) => void; errors: Errors; today: string; prefilled: boolean }) {
  const signers = app.signatories.filter((s) => s.name.trim());
  return (
    <div className="space-y-6">
      {prefilled && <p className="text-sm text-violet-800" data-testid="decl-prefilled-note">Ticked for the demo. A real applicant reads and ticks each declaration.</p>}
      <ul className="space-y-3">
        {declarations(t).map((d) => (
          <li key={d.id}>
            <label className={`flex cursor-pointer gap-3 rounded-xl border p-4 !text-sm !font-normal !text-stone-800 ${errors[`decl.${d.id}`] ? "border-rose-300 bg-rose-50/50" : "border-stone-200 hover:bg-stone-50"}`}>
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-700"
                checked={!!app.decl[d.id]}
                onChange={(e) => set({ decl: { ...app.decl, [d.id]: e.target.checked } })}
                data-testid={`decl-${d.id}`}
              />
              <span>{d.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Signed by"
          value={app.signer}
          onChange={(v) => set({ signer: v })}
          options={signers.map((s) => s.name)}
          placeholder="Choose an authorized signatory"
          error={errors.signer}
          testId="signer"
        />
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-stone-600">Date</span>
          <span className="py-1.5 text-sm">{today}</span>
        </div>
      </div>
      <FeeSummary t={t} />
    </div>
  );
}

function ReviewStep({ t, app, steps, go }: { t: MemberType; app: App; steps: StepId[]; go: (ix: number) => void }) {
  const edit = (s: StepId) => (
    <button type="button" onClick={() => go(steps.indexOf(s))} className="text-sm font-medium text-emerald-800 hover:underline">Edit</button>
  );
  const show = (f: Field) => {
    const v = app.values[f.key];
    return Array.isArray(v) ? v.join(", ") : v || "—";
  };
  return (
    <div className="space-y-6">
      <p className="text-sm text-stone-600">Check everything before you submit. You can go back to any step.</p>
      <Summary title="Membership" action={edit("type")}>
        <KV k="Type" v={`${t.name} (${t.code})`} />
        <KV k="Admission fee" v={kes(t.fees.admission)} />
      </Summary>
      <Summary title="Organization" action={edit("organization")}>
        {[...COMMON_FIELDS, ...t.fields].map((f) => <KV key={f.key} k={f.label} v={show(f)} pre={f.type === "textarea"} />)}
      </Summary>
      <Summary title="People" action={edit("people")}>
        <KV k="Main contact" v={`${app.contact.name}, ${app.contact.position} · ${app.contact.email} · ${app.contact.phone}`} />
        <KV k="Signatories" v={app.signatories.filter((s) => s.name).map((s) => `${s.name} (${s.position})`).join("; ")} />
        <KV k="Owners" v={app.owners.map((o) => `${o.name} ${o.share}%`).join("; ")} />
        <KV k="Platform users" v={app.users.map((u) => `${u.name} (${u.role})`).join("; ")} />
      </Summary>
      {steps.includes("banking") && (
        <Summary title="Settlement account" action={edit("banking")}>
          <KV k="Bank" v={`${app.banking.bank}, ${app.banking.branch}`} />
          <KV k="Account" v={`${app.banking.accountName} · ${app.banking.accountNo} · ${app.banking.currency}`} />
        </Summary>
      )}
      <Summary title="Documents" action={edit("documents")}>
        {t.docs.filter((d) => app.docs[d.id]).map((d) => <KV key={d.id} k={d.label} v={app.docs[d.id].name} />)}
      </Summary>
      <Summary title="Declarations" action={edit("declarations")}>
        <KV k="Declarations made" v={`${declarations(t).length} of ${declarations(t).length}`} />
        <KV k="Signed by" v={app.signer} />
      </Summary>
    </div>
  );
}

// ---------------------------------------------------------------- after submission

function Outcome({ t, app, phase, reference, dates, onChecked }: {
  t: MemberType; app: App; phase: "checking" | "done"; reference: string; dates: { today: string; review: string; decision: string }; onChecked: () => void;
}) {
  const checks = [
    "Business registration confirmed with the Business Registration Service",
    "KRA PIN and tax compliance validated",
    "Signatories' identities verified",
    "Sanctions and politically exposed persons screening: clear",
    t.regulator.check,
    ...(t.trades ? ["Settlement account confirmed with Highlands Settlement Bank"] : []),
  ];
  const [done, setDone] = useState(phase === "done" ? checks.length : 0);
  useEffect(() => {
    if (phase !== "checking") return;
    if (done >= checks.length) { const id = setTimeout(onChecked, 700); return () => clearTimeout(id); }
    const id = setTimeout(() => setDone((n) => n + 1), 650);
    return () => clearTimeout(id);
  }, [done, phase, checks.length, onChecked]);
  const name = String(app.values.legalName);

  return (
    <main className="mx-auto max-w-[880px] px-6 py-12">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        {phase === "checking" ? (
          <>
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Submitting</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Running checks on {name}</h1>
          </>
        ) : (
          <div data-testid="application-done">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-800">✓</span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight">Application received</h1>
            <p className="mt-2 text-stone-600">
              Thank you. {name} has applied to become a {t.name.toLowerCase()}. We&apos;ve sent a confirmation to {app.contact.email} (simulated).
            </p>
            <div className="mt-6 inline-flex flex-col rounded-xl bg-stone-50 px-5 py-3">
              <span className="text-xs text-stone-500">Application reference</span>
              <span className="font-mono text-lg font-semibold" data-testid="application-reference">{reference}</span>
            </div>
          </div>
        )}

        <div className="mt-8">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">Automatic checks</h2>
            <Sim />
          </div>
          <ul className="mt-3 space-y-2">
            {checks.map((c, i) => (
              <li key={c} className="flex items-center gap-3 text-sm">
                {i < done ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-[11px] text-white">✓</span>
                ) : i === done && phase === "checking" ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" aria-label="Checking" />
                ) : (
                  <span className="h-5 w-5 rounded-full border-2 border-stone-200" />
                )}
                <span className={i < done ? "text-stone-800" : "text-stone-400"}>{c}</span>
              </li>
            ))}
          </ul>
        </div>

        {phase === "done" && (
          <>
            <div className="mt-10">
              <h2 className="font-semibold">What happens next</h2>
              <ol className="mt-4 border-l-2 border-emerald-100 pl-6">
                {[
                  [dates.today, "Application submitted", `The ${kes(APPLICATION_FEE_KES)} application fee is invoiced to ${app.contact.email}.`],
                  [`By ${dates.review}`, "Document review", "The membership desk checks every document and may ask for more information."],
                  [`By ${dates.decision}`, "Decision", `Within ${PROCESSING_DAYS} working days of a complete application. On approval, the admission fee of ${kes(t.fees.admission)} is invoiced.`],
                  ["After approval", "Onboarding training", `Each platform user (${app.users.length}) completes KDCM training on the rules, the platform and settlement.`],
                  ["On activation", "Member ID and certificate", `${name} receives a KDCM member ID (${t.code}-…), a membership certificate and log-ins. Membership renews every year at ${kes(t.fees.annual)}.`],
                ].map(([when, title, text], i) => (
                  <li key={title} className="relative pb-6 last:pb-0">
                    <span className={`absolute -left-[31px] top-1 h-3 w-3 rounded-full ${i === 0 ? "bg-emerald-600" : "border-2 border-emerald-300 bg-white"}`} />
                    <p className="text-xs font-medium text-emerald-800">{when}</p>
                    <p className="font-medium">{title}</p>
                    <p className="text-sm text-stone-600">{text}</p>
                  </li>
                ))}
              </ol>
            </div>
            <p className="mt-8 rounded-lg bg-violet-50 px-4 py-3 text-xs text-violet-900">
              Demonstration: this application is not stored. In the run of show, the exchange administrator approves applications on the admin desk, where
              Nyeri Highlands and Sunrise Agro are waiting.
            </p>
            <div className="mt-8 flex flex-wrap gap-3 print:hidden">
              <button type="button" onClick={() => window.print()} className="rounded-full border border-stone-300 px-5 py-2.5 text-sm font-medium hover:bg-stone-50">Print a copy</button>
              <Link href="/membership" className="rounded-full border border-stone-300 px-5 py-2.5 text-sm font-medium hover:bg-stone-50">Back to membership</Link>
              <a href="/membership/apply" className="rounded-full bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900">Start another application</a>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

// ---------------------------------------------------------------- small pieces

function FeeSummary({ t }: { t: MemberType }) {
  return (
    <div className="rounded-xl bg-stone-50 p-5">
      <h3 className="text-sm font-semibold">Fees (illustrative)</h3>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-xs text-stone-500">Application fee, due now</dt><dd className="num font-semibold">{kes(APPLICATION_FEE_KES)}</dd></div>
        <div><dt className="text-xs text-stone-500">Admission fee, on approval</dt><dd className="num font-semibold">{kes(t.fees.admission)}</dd></div>
        <div><dt className="text-xs text-stone-500">Annual renewal</dt><dd className="num font-semibold">{kes(t.fees.annual)}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-stone-500">Invoices are sent by email (simulated). No payment is taken in this demonstration.</p>
    </div>
  );
}

function Sim() {
  return <span className="rounded border border-dashed border-violet-400 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-700">Simulated</span>;
}

function Group({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="font-semibold">{title}</legend>
      {text && <p className="mt-0.5 text-sm text-stone-600">{text}</p>}
      <div className="mt-4">{children}</div>
    </fieldset>
  );
}

function Err({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-sm text-rose-700">{children}</p>;
}

const errClass = (e?: string) => (e ? "!border-rose-400 !ring-2 !ring-rose-200" : "");

function Input({ label, value, onChange, error, type = "text", placeholder, hint, testId }: {
  label: string; value: string; onChange: (v: string) => void; error?: string; type?: string; placeholder?: string; hint?: string; testId?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span>{label}</span>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={`!font-normal ${errClass(error)}`} aria-invalid={!!error} data-testid={testId} />
      {error ? <span className="text-xs font-normal text-rose-700">{error}</span> : hint && <span className="text-[11px] font-normal text-stone-500">{hint}</span>}
    </label>
  );
}

function Select({ label, value, onChange, options, error, placeholder = "Choose…", testId }: {
  label: string; value: string; onChange: (v: string) => void; options: string[]; error?: string; placeholder?: string; testId?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`!font-normal ${errClass(error)}`} aria-invalid={!!error} data-testid={testId}>
        <option value="" disabled>{placeholder}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      {error && <span className="text-xs font-normal text-rose-700">{error}</span>}
    </label>
  );
}

function FieldInput({ f, value, onChange, error }: { f: Field; value: string | string[] | undefined; onChange: (v: string | string[]) => void; error?: string }) {
  const label = `${f.label}${f.required ? "" : " (optional)"}`;
  const wide = f.wide || f.type === "textarea" || f.type === "multi" ? "sm:col-span-2" : "";
  if (f.type === "multi") {
    const v = Array.isArray(value) ? value : [];
    return (
      <div className={wide} data-testid={`field-${f.key}`}>
        <span className="text-xs font-medium text-stone-600">{label}</span>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {f.options!.map((o) => {
            const on = v.includes(o);
            return (
              <button key={o} type="button" aria-pressed={on} onClick={() => onChange(on ? v.filter((x) => x !== o) : [...v, o])}
                className={`rounded-full border px-3.5 py-1.5 text-sm transition ${on ? "border-emerald-700 bg-emerald-50 font-medium text-emerald-900" : "border-stone-300 hover:bg-stone-50"}`}>
                {on && "✓ "}{o}
              </button>
            );
          })}
        </div>
        {error ? <span className="mt-1 block text-xs text-rose-700">{error}</span> : f.hint && <span className="mt-1 block text-[11px] text-stone-500">{f.hint}</span>}
      </div>
    );
  }
  const v = typeof value === "string" ? value : "";
  return (
    <label className={`flex flex-col gap-1 ${wide}`} data-testid={`field-${f.key}`}>
      <span>{label}</span>
      {f.type === "select" ? (
        <select value={v} onChange={(e) => onChange(e.target.value)} className={`!font-normal ${errClass(error)}`} aria-invalid={!!error}>
          <option value="" disabled>Choose…</option>
          {f.options!.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : f.type === "textarea" ? (
        <textarea value={v} onChange={(e) => onChange(e.target.value)} rows={3} placeholder={f.placeholder} className={`!font-normal ${errClass(error)}`} aria-invalid={!!error} />
      ) : (
        <input type={f.type === "number" ? "number" : f.type} inputMode={f.type === "number" ? "numeric" : undefined} value={v} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} className={`!font-normal ${errClass(error)}`} aria-invalid={!!error} />
      )}
      {error ? <span className="text-xs font-normal text-rose-700">{error}</span> : f.hint && <span className="text-[11px] font-normal text-stone-500">{f.hint}</span>}
    </label>
  );
}

/** Editable table rows for people, owners and users. A column with options is a select. */
function Rows<T extends Record<string, string>>({ rows, onChange, blank, min, add, errors, prefix, cols }: {
  rows: T[]; onChange: (r: T[]) => void; blank: T; min: number; add: string; errors: Errors; prefix: string; cols: [keyof T & string, string, string[]?][];
}) {
  const up = (i: number, k: string, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="space-y-3">
      {rows.map((r, i) => (
        <div key={i} className="grid items-start gap-3 rounded-xl border border-stone-200 p-3 sm:grid-cols-[repeat(var(--n),minmax(0,1fr))_auto]" style={{ "--n": cols.length } as React.CSSProperties}>
          {cols.map(([k, label, options]) => {
            const err = errors[`${prefix}.${i}.${k}`];
            return options ? (
              <Select key={k} label={label} value={r[k]} onChange={(v) => up(i, k, v)} options={options} error={err} />
            ) : (
              <Input key={k} label={label} value={r[k]} onChange={(v) => up(i, k, v)} error={err} type={k === "share" ? "number" : k === "email" ? "email" : "text"} />
            );
          })}
          <button type="button" disabled={rows.length <= min} onClick={() => onChange(rows.filter((_, j) => j !== i))} className="self-center text-sm text-stone-500 hover:text-rose-700 disabled:hidden sm:mt-5 sm:disabled:invisible sm:disabled:block" aria-label="Remove">
            Remove
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { ...blank }])} className="text-sm font-medium text-emerald-800 hover:underline">+ {add}</button>
    </div>
  );
}

function Summary({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-stone-200">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action}
      </div>
      <dl className="divide-y divide-stone-100 px-4">{children}</dl>
    </div>
  );
}

function KV({ k, v, pre }: { k: string; v: string; pre?: boolean }) {
  return (
    <div className="grid gap-1 py-2 text-sm sm:grid-cols-[240px_1fr]">
      <dt className="text-stone-500">{k}</dt>
      <dd className={pre ? "whitespace-pre-line" : ""}>{v}</dd>
    </div>
  );
}
