import { formatDate } from "@/domain/clock";
export { formatDate };

export function money(n: number | undefined | null): string {
  if (n === undefined || n === null) return "—";
  return (n < 0 ? "−" : "") + "US$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
}

export function kes(n: number | undefined | null): string {
  if (n === undefined || n === null) return "—";
  return "KES " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "Dec 8, 2026 09:00" in EAT. */
export function dateTime(iso: string | undefined): string {
  if (!iso) return "—";
  const t = new Date(new Date(iso).getTime() + 3 * 3600 * 1000).toISOString().slice(11, 16);
  return `${formatDate(iso)} ${t}`;
}

export function label(s: string | undefined): string {
  if (!s) return "—";
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function pct(n: number): string {
  return `${+(n * 100).toFixed(3)}%`;
}
