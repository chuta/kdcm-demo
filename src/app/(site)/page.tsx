import Link from "next/link";
import type { ReactNode } from "react";
import { marketData } from "@/domain/queries";
import { store } from "@/server/market";

// Public landing page: welcomes visitors and leads into the demonstrator (/start).
// All figures are read live from the demo market. Images are local screenshots of the app.
export const dynamic = "force-dynamic";

const usd0 = (n: number) => `US$${Math.round(n).toLocaleString("en-US")}`;

export default function Landing() {
  const s = store();
  const md = marketData(s);
  const aa = md.grades.find((g) => g.grade === "AA");
  const participants = s.list("participants").filter((p) => p.status === "approved" && !["admin", "compliance"].includes(p.role)).length;
  const sales = s.list("sessions").filter((x) => x.status === "closed").length;
  const tonnes = (md.totalBags * 50) / 1000;
  const grades = (id: string) => s.get("categories", id)?.grades.map((g) => g.code) ?? [];

  return (
    <div className="bg-white text-stone-900">
      <div className="bg-amber-300 px-4 py-1 text-center text-xs font-semibold text-amber-950" data-testid="demo-banner">
        Demo environment: illustrative data · Test environment · Not approved for live trading
      </div>

      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-[#0a2a1f] text-white">
        <HeroBackdrop />
        <nav className="relative z-10 mx-auto flex max-w-[1320px] items-center gap-8 px-6 py-5 lg:px-10">
          <Link href="/" className="flex items-center gap-3">
            <Logo />
            <span className="leading-tight">
              <span className="block text-lg font-bold tracking-tight">KDCM</span>
              <span className="hidden text-[11px] text-emerald-100/70 sm:block">Kenya Digital Commodity Exchange Market</span>
            </span>
          </Link>
          <div className="ml-auto hidden items-center gap-7 text-sm text-emerald-50/80 md:flex">
            <a href="#how" className="hover:text-white">How it works</a>
            <a href="#products" className="hover:text-white">Products</a>
            <a href="#participants" className="hover:text-white">Participants</a>
            <Link href="/market" className="hover:text-white">Market data</Link>
          </div>
          <Link href="/start" className="ml-auto whitespace-nowrap rounded-full border border-white/25 px-4 py-2 text-sm font-medium hover:bg-white/10 md:ml-0">
            Access KDCM
          </Link>
        </nav>

        <div className="relative z-10 mx-auto grid max-w-[1320px] items-center gap-14 px-6 pb-28 pt-10 lg:grid-cols-12 lg:px-10 lg:pb-36 lg:pt-16">
          <div className="lg:col-span-5">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-xs font-medium text-emerald-100">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Welcome to KDCM
            </p>
            <h1 className="mt-6 text-5xl font-semibold leading-[1.05] tracking-tight text-balance lg:text-6xl">
              Kenya&apos;s coffee, traded <span className="text-amber-300">on trust.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-emerald-50/80">
              The Kenya Digital Commodity Exchange Market brings cooperatives, warehouses, certifiers, buyers and banks onto one
              transparent marketplace: certified lots, electronic warehouse receipts and settlement where nobody pays or delivers alone.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/start" data-testid="access-kdcm" className="group inline-flex items-center gap-2 rounded-full bg-amber-300 px-7 py-3.5 text-base font-semibold text-stone-950 shadow-lg shadow-amber-300/20 transition hover:bg-amber-200">
                Access KDCM
                <span aria-hidden className="transition group-hover:translate-x-0.5">→</span>
              </Link>
              <Link href="/market" className="inline-flex items-center gap-2 rounded-full px-5 py-3.5 text-base font-medium text-white hover:bg-white/10">
                See market prices
              </Link>
            </div>
            <ul className="mt-10 grid max-w-lg grid-cols-1 gap-2.5 text-sm text-emerald-50/80 sm:grid-cols-2">
              {["Certified, graded lots", "Electronic warehouse receipts", "Delivery versus payment", "Built for a CMA sandbox"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  {t}
                </li>
              ))}
            </ul>
          </div>

          {/* Product imagery */}
          <div className="relative lg:col-span-7">
            <div className="relative ml-auto w-full max-w-[720px] lg:translate-x-6">
              <BrowserFrame title="Lot KD-0412 · Nyeri Highlands Coffee Cooperative">
                <img src="/landing/lot.png" alt="A coffee lot on KDCM: grade, cup score, warehouse receipt, certifications and the trade" width={1280} height={760} className="block w-full" />
              </BrowserFrame>
              <div className="absolute -bottom-16 -left-6 hidden w-[52%] sm:block lg:-left-16">
                <BrowserFrame title="Public market data" small>
                  <img src="/landing/market.png" alt="Public market data: prices by grade and weekly volume" width={1280} height={760} className="block w-full" />
                </BrowserFrame>
              </div>
              {aa && (
                <FloatCard className="-top-6 right-4 lg:-right-4">
                  <span className="text-[11px] uppercase tracking-wide text-stone-500">Arabica AA · last price</span>
                  <span className="text-2xl font-semibold tracking-tight">{usd0(aa.last)}<span className="text-sm font-normal text-stone-500"> / 50 kg bag</span></span>
                </FloatCard>
              )}
              <FloatCard className="-bottom-8 right-8 hidden sm:flex">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6"><path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </span>
                  Settled: delivery versus payment
                </span>
                <span className="text-xs text-stone-500">Title moves only when payment is confirmed</span>
              </FloatCard>
            </div>
          </div>
        </div>
      </section>

      {/* Live figures */}
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto grid max-w-[1320px] grid-cols-2 gap-y-2 divide-stone-200 px-6 py-10 md:grid-cols-4 md:divide-x lg:px-10">
          <Figure value={`${md.totalBags.toLocaleString("en-US")}`} label="Bags traded" hint={`${tonnes.toFixed(1)} tonnes`} />
          <Figure value={usd0(md.totalValue)} label="Value traded" hint={`across ${sales} weekly sales`} />
          <Figure value={aa ? usd0(aa.average) : "—"} label="Average AA price" hint="per 50 kg bag, volume-weighted" />
          <Figure value={String(participants)} label="Approved participants" />
        </div>
        <p className="mx-auto max-w-[1320px] px-6 pb-6 text-xs text-stone-400 lg:px-10">Live from the demonstration market. Illustrative data.</p>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-6 bg-stone-50">
        <div className="mx-auto max-w-[1320px] px-6 py-24 lg:px-10">
          <SectionHead eyebrow="How it works" title="From the factory to the buyer, in five steps" text="Every lot follows the same path, and each step is checked before the next can start." />
          <ol className="mt-14 grid gap-5 md:grid-cols-5">
            {[
              ["box", "Deliver and weigh", "The cooperative delivers to a licensed warehouse. Weight, moisture and bay are recorded."],
              ["shield", "Certify", "Accredited inspectors grade the lot and record cup scores and sustainability certificates."],
              ["receipt", "Issue a receipt", "An electronic warehouse receipt is issued through the central registry. It can be used once."],
              ["swap", "Trade", "Lots are listed against approved contracts and sold in a weekly call auction or continuously."],
              ["bank", "Settle", "Payment and title change hands together, within five working days. The cooperative is paid in shillings."],
            ].map(([icon, title, text], i) => (
              <li key={title} className="relative rounded-2xl border border-stone-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800"><Icon name={icon} /></span>
                  <span className="text-sm font-semibold text-stone-300">0{i + 1}</span>
                </div>
                <h3 className="mt-5 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Feature: traceability */}
      <Feature
        eyebrow="Traceability"
        title="Every bag traceable to its factory"
        text="Each lot keeps its full story: the cooperative and factory it came from, who weighed and graded it, which certificates it carries and every change of ownership. Every step is written to an audit log that cannot be edited."
        points={["Origin, grade and cup score on every lot", "Sustainability certificates checked before listing", "A permanent, append-only record of every action"]}
        image="/landing/trace.png"
        alt="The traceability timeline of lot KD-0412"
        imageTitle="Traceability · KD-0412"
      />

      {/* Feature: payouts */}
      <Feature
        reverse
        eyebrow="Fair, fast settlement"
        title="Cooperatives see what they earn, and when"
        text="Prices are discovered in the open and every participant pays the same clearing price in an auction. Fees are shown before a bid is placed. Once the buyer pays and the warehouse releases, the cooperative's payout in shillings appears on its screen."
        points={["Delivery versus payment, within five working days", "Fees set by the exchange and shown up front", "Segregated client accounts at the settlement bank"]}
        image="/landing/cooperative.png"
        alt="The cooperative workspace showing lots, listings and payouts"
        imageTitle="Cooperative · Sales and payouts"
      />

      {/* Products */}
      <section id="products" className="scroll-mt-6 bg-[#0a2a1f] text-white">
        <div className="mx-auto max-w-[1320px] px-6 py-24 lg:px-10">
          <SectionHead dark eyebrow="Products" title="Coffee first. Built for more." text="Contracts are configuration: each sets the grades, certifications, delivery points and settlement terms a lot must meet." />
          <div className="mt-14 grid gap-5 md:grid-cols-3">
            <Product
              name="Arabica spot"
              code="KDCM-COF-ARA-SPOT"
              how="Weekly call auction"
              grades={grades("cat-arabica")}
              price={aa ? `AA last ${usd0(aa.last)}` : undefined}
            />
            <Product name="Robusta spot" code="KDCM-COF-ROB-SPOT" how="Continuous trading" grades={grades("cat-robusta")} />
            <div className="flex flex-col justify-between rounded-2xl border border-dashed border-white/20 p-7">
              <div>
                <h3 className="text-xl font-semibold">More commodities</h3>
                <p className="mt-3 text-sm leading-relaxed text-emerald-50/70">
                  A new commodity, grade or certification scheme is added by the exchange as configuration, with no change to the software.
                </p>
              </div>
              <Link href="/start" className="mt-8 text-sm font-medium text-amber-300 hover:text-amber-200">See it in the demo →</Link>
            </div>
          </div>
        </div>
      </section>

      {/* Participants */}
      <section id="participants" className="scroll-mt-6 bg-white">
        <div className="mx-auto max-w-[1320px] px-6 py-24 lg:px-10">
          <SectionHead eyebrow="Participants" title="One market, every role" text="Each participant has its own workspace, and every action is checked against its role and status." />
          <div className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-stone-200 bg-stone-200 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["leaf", "Producers and cooperatives", "List certified lots, set reserve prices and follow every payout."],
              ["box", "Warehouse operators", "Receive, weigh and store lots, and release them on settlement."],
              ["shield", "Certification bodies", "Record inspection results against configurable schemes."],
              ["swap", "Buyers", "Bid with funds checked in advance and see every fee before trading."],
              ["people", "Brokers", "Trade for clients, with risk disclosures and client limits."],
              ["bank", "Settlement banks", "Hold client funds separately, confirm payments and reconcile daily."],
              ["eye", "Compliance", "Watch for unusual trading, set limits and halt a market if needed."],
              ["chart", "The public", "Open prices and volumes for every grade, free to anyone."],
            ].map(([icon, title, text]) => (
              <div key={title} className="bg-white p-7">
                <span className="text-emerald-800"><Icon name={icon} /></span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      <section className="relative isolate overflow-hidden bg-emerald-900 text-white">
        <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_120%_at_85%_0%,rgba(252,211,77,0.18),transparent_60%)]" />
        <div className="mx-auto flex max-w-[1320px] flex-col items-start gap-8 px-6 py-20 md:flex-row md:items-center lg:px-10">
          <div className="max-w-2xl">
            <h2 className="text-4xl font-semibold tracking-tight">See the market at work</h2>
            <p className="mt-4 text-lg text-emerald-50/80">Follow one certified lot from the warehouse to settlement, as every participant.</p>
          </div>
          <Link href="/start" className="group inline-flex items-center gap-2 rounded-full bg-amber-300 px-7 py-3.5 text-base font-semibold text-stone-950 hover:bg-amber-200 md:ml-auto">
            Access KDCM <span aria-hidden className="transition group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </section>

      <footer className="bg-[#071d16] text-emerald-50/60">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-6 px-6 py-12 text-sm md:flex-row md:items-start lg:px-10">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="leading-tight">
              <span className="block font-semibold text-white">KDCM</span>
              <span className="block text-xs">Kenya Digital Commodity Exchange Market (working name)</span>
            </span>
          </div>
          <p className="max-w-xl text-xs leading-relaxed md:ml-auto">
            A concept demonstrator. All organizations, people and figures are invented or illustrative, and nothing here is approved for live
            trading. Concept demonstrator by UTribe.
          </p>
        </div>
      </footer>
    </div>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0" aria-hidden>
      <rect width="40" height="40" rx="11" fill="#047857" />
      <ellipse cx="20" cy="20" rx="9" ry="12.5" transform="rotate(35 20 20)" fill="#fcd34d" />
      <path d="M14.5 27.5c4-3 3-9 0-11.5M14.5 16c3.5-4 9-4.5 11-1.5" transform="rotate(8 20 20)" fill="none" stroke="#047857" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/** Highland terraces at dusk, drawn in SVG so the page needs no photo and loads offline. */
function HeroBackdrop() {
  return (
    <div aria-hidden className="absolute inset-0 -z-0">
      <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_75%_10%,rgba(16,185,129,0.25),transparent_60%),radial-gradient(40%_40%_at_10%_90%,rgba(252,211,77,0.12),transparent_70%)]" />
      <svg className="absolute inset-x-0 bottom-0 h-[55%] w-full" viewBox="0 0 1440 400" preserveAspectRatio="none">
        <path d="M0 210 C 220 140 380 190 560 150 S 900 90 1080 140 S 1320 120 1440 100 V400 H0Z" fill="#0f3a2b" />
        <path d="M0 270 C 240 210 420 260 640 220 S 980 180 1180 230 S 1360 210 1440 200 V400 H0Z" fill="#124634" />
        <path d="M0 330 C 260 290 480 330 720 300 S 1100 270 1440 290 V400 H0Z" fill="#15523c" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M0 ${300 + i * 16} C 260 ${262 + i * 16} 480 ${302 + i * 16} 720 ${272 + i * 16} S 1100 ${242 + i * 16} 1440 ${262 + i * 16}`} fill="none" stroke="#1d6b4e" strokeWidth="1.2" strokeDasharray="2 7" strokeLinecap="round" opacity={0.7 - i * 0.08} />
        ))}
      </svg>
    </div>
  );
}

function BrowserFrame({ title, small, children }: { title: string; small?: boolean; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl bg-white shadow-2xl shadow-black/40 ring-1 ring-black/10">
      <div className={`flex items-center gap-1.5 border-b border-stone-200 bg-stone-100 ${small ? "px-3 py-1.5" : "px-4 py-2.5"}`}>
        <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
        <span className={`ml-3 truncate text-stone-500 ${small ? "text-[10px]" : "text-xs"}`}>{title}</span>
      </div>
      {children}
    </div>
  );
}

function FloatCard({ className, children }: { className: string; children: ReactNode }) {
  return <div className={`absolute z-10 flex flex-col gap-0.5 rounded-xl bg-white px-4 py-3 text-stone-900 shadow-xl shadow-black/25 ring-1 ring-black/5 ${className}`}>{children}</div>;
}

function Figure({ value, label, hint }: { value: string; label: string; hint?: string }) {
  return (
    <div className="px-2 py-4 md:px-8 md:first:pl-0">
      <div className="num text-3xl font-semibold tracking-tight">{value}</div>
      <div className="mt-1 text-sm text-stone-600">{label}</div>
      {hint && <div className="text-xs text-stone-400">{hint}</div>}
    </div>
  );
}

function SectionHead({ eyebrow, title, text, dark }: { eyebrow: string; title: string; text: string; dark?: boolean }) {
  return (
    <div className="max-w-2xl">
      <p className={`text-sm font-semibold ${dark ? "text-amber-300" : "text-emerald-700"}`}>{eyebrow}</p>
      <h2 className="mt-3 text-4xl font-semibold tracking-tight text-balance">{title}</h2>
      <p className={`mt-4 text-lg leading-relaxed ${dark ? "text-emerald-50/70" : "text-stone-600"}`}>{text}</p>
    </div>
  );
}

function Feature({ eyebrow, title, text, points, image, alt, imageTitle, reverse }: {
  eyebrow: string; title: string; text: string; points: string[]; image: string; alt: string; imageTitle: string; reverse?: boolean;
}) {
  return (
    <section className={reverse ? "bg-stone-50" : "bg-white"}>
      <div className="mx-auto grid max-w-[1320px] items-center gap-14 px-6 py-24 lg:grid-cols-12 lg:px-10">
        <div className={`lg:col-span-5 ${reverse ? "lg:order-2" : ""}`}>
          <SectionHead eyebrow={eyebrow} title={title} text={text} />
          <ul className="mt-8 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-stone-700">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
                  <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className={`lg:col-span-7 ${reverse ? "lg:order-1" : ""}`}>
          <div className="rounded-2xl bg-gradient-to-br from-emerald-100 via-stone-100 to-amber-100 p-4 sm:p-8">
            <BrowserFrame title={imageTitle}>
              <img src={image} alt={alt} width={1280} height={760} loading="lazy" className="block w-full" />
            </BrowserFrame>
          </div>
        </div>
      </div>
    </section>
  );
}

function Product({ name, code, how, grades, price }: { name: string; code: string; how: string; grades: string[]; price?: string }) {
  return (
    <div className="flex flex-col rounded-2xl border border-white/10 bg-white/5 p-7 backdrop-blur">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-xl font-semibold">{name}</h3>
        <span className="rounded-full bg-emerald-300/15 px-2.5 py-0.5 text-xs font-medium text-emerald-200">{how}</span>
      </div>
      <p className="mt-1 font-mono text-xs text-emerald-50/50">{code}</p>
      <div className="mt-6 flex flex-wrap gap-2">
        {grades.map((g) => <span key={g} className="rounded-md border border-white/15 px-2 py-1 text-xs">{g}</span>)}
      </div>
      <div className="mt-auto pt-8 text-sm text-emerald-50/70">{price ?? "US$ per 50 kg bag · settled T+5"}</div>
    </div>
  );
}

const ICONS: Record<string, string> = {
  box: "M3 7.5l9-4.5 9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9",
  shield: "M12 3l8 3v6c0 4.6-3.4 8.1-8 9-4.6-.9-8-4.4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  swap: "M4 8h14l-4-4M20 16H6l4 4",
  bank: "M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18",
  leaf: "M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c1.8.7 3 2.4 3.5 5.2",
  eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  chart: "M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3",
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}
