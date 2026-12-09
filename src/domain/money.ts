/** Round to cents, half away from zero, avoiding binary float drift. */
export function cents(n: number): number {
  return Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-9) / 100;
}

export function usd(n: number): string {
  return (n < 0 ? "−" : "") + "US$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}

export function kes(n: number): string {
  return "KES " + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
