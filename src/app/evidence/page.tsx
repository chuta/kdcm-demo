import { Card, Page, Sim } from "@/ui/kit";

export default async function Evidence({ searchParams }: { searchParams: Promise<{ ref?: string; name?: string }> }) {
  const { ref, name } = await searchParams;
  return (
    <Page title={name ?? "Evidence"} subtitle={ref}>
      <Card title={<>Evidence document <Sim what="Certification body and lab systems" /></>}>
        <div className="flex h-72 items-center justify-center rounded-md border-2 border-dashed border-stone-300 bg-stone-50 text-center text-sm text-stone-500">
          <div>
            <div className="text-base font-semibold text-stone-700">{name}</div>
            <div className="mt-1">Stored reference: <code>{ref}</code></div>
            <div className="mt-3 max-w-md">In the demo, evidence is a reference to a document held by the certification body. A real integration would open the signed certificate or lab report here.</div>
          </div>
        </div>
      </Card>
    </Page>
  );
}
