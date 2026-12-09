"use client";
// D51: member preferences and the exchange's event catalogue editor.
import { useState } from "react";
import { Button, useCommand } from "./client";

export function PrefToggle({ event, channel, on, locked }: { event: string; channel: string; on: boolean; locked: boolean }) {
  const { run, busy } = useCommand();
  const [checked, setChecked] = useState(on);
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={locked || busy}
      title={locked ? "Mandatory: cannot be switched off" : undefined}
      data-testid={`pref-${event}-${channel}`}
      onChange={async (e) => {
        const next = e.target.checked;
        setChecked(next);
        const r = await run("notifications.setPreference", { event, channel, on: next }, next ? "Switched on." : "Switched off.");
        if (!r.ok) setChecked(!next);
      }}
    />
  );
}

export function LangPicker({ lang }: { lang: string }) {
  const { run, busy } = useCommand();
  const [v, setV] = useState(lang);
  return (
    <select value={v} disabled={busy} data-testid="pref-lang" onChange={(e) => (setV(e.target.value), run("notifications.setPreference", { lang: e.target.value }, e.target.value === "sw" ? "Messages will be in Swahili where a template exists." : "Messages will be in English."))}>
      <option value="en">English</option>
      <option value="sw">Kiswahili</option>
    </select>
  );
}

const CH: [string, string][] = [["in_app", "In-app"], ["email", "Email"], ["sms", "SMS"]];

export function EventEditor({ code, channels, recipients, mandatory, options }: { code: string; channels: string[]; recipients: string[]; mandatory: boolean; options: Record<string, string> }) {
  const { run, busy } = useCommand();
  const [ch, setCh] = useState(channels);
  const [rc, setRc] = useState(recipients);
  const [m, setM] = useState(mandatory);
  const dirty = ch.join() !== channels.join() || rc.join() !== recipients.join() || m !== mandatory;
  const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-testid={`event-${code}`}>
      <span className="flex gap-2">{CH.map(([k, l]) => <label key={k} className="flex items-center gap-1 font-normal text-stone-800"><input type="checkbox" checked={ch.includes(k)} onChange={(e) => setCh(toggle(ch, k, e.target.checked))} data-testid={`event-${code}-${k}`} />{l}</label>)}</span>
      <span className="flex gap-2 text-stone-600">To: {Object.entries(options).map(([k, l]) => <label key={k} className="flex items-center gap-1 font-normal text-stone-800"><input type="checkbox" checked={rc.includes(k)} onChange={(e) => setRc(toggle(rc, k, e.target.checked))} />{l}</label>)}</span>
      <label className="flex items-center gap-1 font-normal text-stone-800"><input type="checkbox" checked={m} onChange={(e) => setM(e.target.checked)} data-testid={`event-${code}-mandatory`} />Mandatory</label>
      {dirty && <Button kind="primary" disabled={busy} data-testid={`event-${code}-save`} onClick={() => run("notifications.configureEvent", { code, changes: { channels: CH.map(([k]) => k).filter((k) => ch.includes(k)), recipients: rc, mandatory: m } }, "Event catalogue updated.")}>{busy ? "Saving…" : "Save"}</Button>}
    </div>
  );
}
