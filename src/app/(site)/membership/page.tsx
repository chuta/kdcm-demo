import Link from "next/link";
import { APPLICATION_FEE_KES, MEMBER_TYPES, PROCESSING_DAYS, kes } from "@/ui/membership/config";
import { Check, DemoBanner, SiteFooter, SiteHero } from "@/ui/site";

export const metadata = { title: "Membership · KDCM" };

const STEPS = [
  ["Apply online", "Choose a membership type, then give your organization's details, signatories, settlement account and documents."],
  ["Checks and review", "Registration, tax, identity, sanctions and licence checks, then a review by the exchange's membership desk."],
  ["Decision", `Applicants hear the outcome within ${PROCESSING_DAYS} working days of a complete application. Admission fees are invoiced on approval.`],
  ["Training and activation", "Users complete onboarding training. The member receives a KDCM member ID, a membership certificate and log-ins."],
];

export default function Membership() {
  return (
    <div className="bg-white text-stone-900">
      <DemoBanner />
      <SiteHero
        eyebrow="Membership"
        title="Join the market that pays on delivery"
        text={<>Every participant on KDCM is a member: producers, buyers, brokers, warehouses, certifiers and settlement banks. Choose the membership that matches what you do, then apply online in about fifteen minutes.</>}
      >
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href="/membership/apply" data-testid="membership-apply" className="inline-flex items-center gap-2 rounded-full bg-amber-300 px-7 py-3.5 font-semibold text-stone-950 hover:bg-amber-200">
            Start an application <span aria-hidden>→</span>
          </Link>
          <a href="#types" className="inline-flex items-center rounded-full px-5 py-3.5 font-medium text-white hover:bg-white/10">Compare membership types</a>
        </div>
      </SiteHero>

      {/* Process */}
      <section className="border-b border-stone-200 bg-white">
        <ol className="mx-auto grid max-w-[1320px] gap-8 px-6 py-14 md:grid-cols-4 lg:px-10">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-800 text-sm font-semibold text-white">{i + 1}</span>
                <span className="h-px flex-1 bg-stone-200" aria-hidden />
              </div>
              <h2 className="mt-4 font-semibold">{title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Types */}
      <section id="types" className="scroll-mt-6 bg-stone-50">
        <div className="mx-auto max-w-[1320px] px-6 py-20 lg:px-10">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-emerald-700">Membership types</p>
            <h2 className="mt-3 text-4xl font-semibold tracking-tight">Seven ways to take part</h2>
            <p className="mt-4 text-lg text-stone-600">
              What a member may do on the exchange depends on its membership. Every application carries a {kes(APPLICATION_FEE_KES)} processing fee.
            </p>
          </div>
          <div className="mt-12 grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
            {MEMBER_TYPES.map((t) => (
              <article key={t.id} className="flex flex-col rounded-2xl border border-stone-200 bg-white p-7" data-testid={`type-${t.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-semibold">{t.name}</h3>
                    <p className="mt-1 text-sm text-stone-600">{t.who}</p>
                  </div>
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800">{t.code}</span>
                </div>
                <div className="mt-6 space-y-2 text-sm">
                  {t.can.map((c) => (
                    <p key={c} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 text-emerald-700" />{c}</p>
                  ))}
                  {t.cannot.map((c) => (
                    <p key={c} className="flex gap-2 text-stone-500"><span aria-hidden className="w-4 text-center">–</span>{c}</p>
                  ))}
                </div>
                <details className="group mt-6 rounded-xl bg-stone-50 px-4 py-3 text-sm">
                  <summary className="cursor-pointer list-none font-medium text-stone-700 marker:hidden">
                    <span className="group-open:hidden">Show requirements</span><span className="hidden group-open:inline">Requirements</span>
                  </summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-stone-600">
                    {t.requirements.map((r) => <li key={r}>{r}</li>)}
                  </ul>
                </details>
                <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-stone-100 pt-5 text-sm">
                  <div><dt className="text-xs text-stone-500">Admission fee</dt><dd className="num font-semibold">{kes(t.fees.admission)}</dd></div>
                  <div><dt className="text-xs text-stone-500">Annual renewal</dt><dd className="num font-semibold">{kes(t.fees.annual)}</dd></div>
                </dl>
                <div className="mt-auto pt-6">
                  <span className="text-xs text-stone-500">In the demo: {t.persona.user}, {t.persona.title}</span>
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                    <Link href={`/membership/apply?type=${t.id}&prefill=1`} data-testid={`prefill-${t.id}`} className="text-sm font-semibold text-violet-700 hover:text-violet-900" title={`Open the application filled in as ${t.persona.user}`}>
                      Try with sample data
                    </Link>
                    <Link href={`/membership/apply?type=${t.id}`} data-testid={`apply-${t.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-emerald-800 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900">
                      Apply <span aria-hidden>→</span>
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <p className="mt-6 text-xs text-stone-500">Fees and net-worth thresholds are illustrative, to be set by the exchange and agreed with the Capital Markets Authority.</p>
        </div>
      </section>

      {/* Not a member type */}
      <section className="bg-white">
        <div className="mx-auto grid max-w-[1320px] gap-5 px-6 py-16 md:grid-cols-2 lg:px-10">
          <div className="rounded-2xl border border-stone-200 p-7">
            <h3 className="font-semibold">Trading through a broker</h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Smaller buyers and sellers do not need membership of their own. They trade as clients of a broker member, which onboards them, records
              their risk disclosure and settles for them. In the demo, Mombasa Green Coffee Traders buys this way through Rift Valley Commodity Brokers.
            </p>
          </div>
          <div className="rounded-2xl border border-stone-200 p-7">
            <h3 className="font-semibold">Exchange staff</h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Exchange administrators and compliance officers work for KDCM. They are set up by the exchange itself, not through membership, and their
              access is reviewed separately.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-emerald-900 text-white">
        <div className="mx-auto flex max-w-[1320px] flex-col items-start gap-6 px-6 py-16 md:flex-row md:items-center lg:px-10">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight">Ready to apply?</h2>
            <p className="mt-2 text-emerald-50/80">This is a demonstration: nothing you enter is stored or sent anywhere.</p>
          </div>
          <Link href="/membership/apply" className="inline-flex items-center gap-2 rounded-full bg-amber-300 px-7 py-3.5 font-semibold text-stone-950 hover:bg-amber-200 md:ml-auto">
            Start an application <span aria-hidden>→</span>
          </Link>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
