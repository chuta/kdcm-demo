import { addWorkingDaysDate, eatTime, formatDate } from "@/domain/clock";
import { store } from "@/server/market";
import { PROCESSING_DAYS } from "@/ui/membership/config";
import { ApplyWizard } from "@/ui/membership/wizard";
import { DemoBanner, SiteFooter, SiteNav } from "@/ui/site";

export const metadata = { title: "Membership application · KDCM" };
export const dynamic = "force-dynamic";

// The application is kept in the browser only. The server supplies nothing but dates from the
// demo clock (with Kenyan public holidays), so the "what happens next" timeline is consistent.
export default async function Apply({ searchParams }: { searchParams: Promise<{ type?: string; prefill?: string }> }) {
  const { type, prefill } = await searchParams;
  const cfg = store().getConfig();
  const on = (n: number) => formatDate(eatTime(addWorkingDaysDate(cfg.clock, n, cfg.holidays)));
  const dates = { today: formatDate(cfg.clock), review: on(5), decision: on(PROCESSING_DAYS) };
  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <DemoBanner />
      <div className="bg-[#0a2a1f] text-white">
        <SiteNav />
      </div>
      <ApplyWizard key={`${type}-${prefill}`} initialType={type} initialPrefill={prefill === "1"} dates={dates} />
      <SiteFooter />
    </div>
  );
}
