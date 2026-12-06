"use client";
// The intro shown when someone clicks "Access KDCM" (D46). It covers /start while the page is
// already rendered underneath, ticks through what is loading, then sweeps away. Click or any key
// skips it. People who ask for reduced motion get a short fade instead of the sweep.
import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "./site";

const NORMAL_MS = 3600;
const REDUCED_MS = 1600;
const EXIT_MS = 700;

export function Preloader({ lines }: { lines: string[] }) {
  const [step, setStep] = useState(0); // lines ticked so far
  const [phase, setPhase] = useState<"run" | "exit" | "done">("run");
  const ended = useRef(false);

  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    setStep(lines.length);
    setPhase("exit");
    setTimeout(() => {
      setPhase("done");
      document.body.style.overflow = "";
      window.history.replaceState(window.history.state, "", "/start"); // a reload does not replay the intro
    }, EXIT_MS);
  }, [lines.length]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const total = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? REDUCED_MS : NORMAL_MS;
    const timers = lines.map((_, i) => setTimeout(() => setStep(i + 1), 350 + ((i + 1) * (total - 700)) / (lines.length + 1)));
    timers.push(setTimeout(finish, total));
    const skip = () => finish();
    window.addEventListener("keydown", skip);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("keydown", skip);
      document.body.style.overflow = "";
    };
  }, [finish, lines]);

  if (phase === "done") return null;
  const ready = step >= lines.length;
  return (
    <div
      className={`kdcm-intro fixed inset-0 z-[100] flex cursor-pointer items-center justify-center overflow-hidden bg-[#06201a] text-white ${phase === "exit" ? "kdcm-intro-exit" : ""}`}
      onClick={finish}
      role="status"
      aria-live="polite"
      aria-label={ready ? "KDCM is ready" : "Loading KDCM demo data"}
      data-testid="preloader"
    >
      {/* Backdrop: glow, faint grid and the light sweep */}
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(55%_60%_at_50%_45%,rgba(16,185,129,0.28),transparent_70%),radial-gradient(35%_40%_at_85%_100%,rgba(252,211,77,0.12),transparent_70%)]" />
      <div aria-hidden className="kdcm-intro-grid absolute inset-0 opacity-[0.07]" />
      <div aria-hidden className="kdcm-intro-swish absolute inset-y-[-20%] left-0 w-[45%]" />

      <div className="relative flex w-full max-w-md flex-col items-center px-8 text-center">
        <div className="kdcm-intro-logo scale-[1.6]"><Logo /></div>
        <div className="kdcm-intro-word mt-9 text-4xl font-bold tracking-[0.35em] sm:text-5xl">KDCM</div>
        <div className="mt-2 text-xs text-emerald-100/60">Kenya Digital Commodity Exchange Market</div>

        <div className="mt-10 text-sm font-medium text-amber-300" data-testid="preloader-title">
          {ready ? "KDCM is ready" : <>Loading KDCM demo data<span className="kdcm-dots" aria-hidden /></>}
        </div>
        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-white/10">
          <div className="kdcm-intro-bar h-full rounded-full bg-gradient-to-r from-emerald-400 via-emerald-300 to-amber-300" style={{ width: `${Math.round((step / lines.length) * 100)}%` }} />
        </div>
        <ul className="mt-6 w-full space-y-2 text-left text-sm">
          {lines.map((l, i) => (
            <li key={l} className={`flex items-center gap-2.5 transition-all duration-500 ${i < step ? "translate-y-0 opacity-100" : i === step ? "translate-y-0 opacity-50" : "translate-y-1 opacity-0"}`}>
              <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${i < step ? "bg-emerald-400 text-[#06201a]" : "border border-white/30"}`}>
                {i < step && <svg viewBox="0 0 20 20" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" /></svg>}
              </span>
              <span className={i < step ? "text-emerald-50" : "text-emerald-50/70"}>{l}</span>
            </li>
          ))}
        </ul>
        <p className="mt-10 text-[11px] text-white/40">Click or press any key to skip</p>
      </div>
    </div>
  );
}
