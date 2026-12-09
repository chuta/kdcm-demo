// Calendar helpers. All business dates are Kenyan calendar dates (EAT, UTC+3).
import type { ISODate } from "./types";

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The EAT calendar date (YYYY-MM-DD) of a timestamp. */
export function eatDate(iso: ISODate): string {
  return new Date(new Date(iso).getTime() + EAT_OFFSET_MS).toISOString().slice(0, 10);
}

/** A timestamp for a given EAT date and time. */
export function eatTime(date: string, time = "00:00:00"): ISODate {
  return new Date(new Date(`${date}T${time}Z`).getTime() - EAT_OFFSET_MS).toISOString();
}

export function addDays(iso: ISODate, days: number): ISODate {
  return new Date(new Date(iso).getTime() + days * DAY_MS).toISOString();
}

export function addMinutes(iso: ISODate, mins: number): ISODate {
  return new Date(new Date(iso).getTime() + mins * 60_000).toISOString();
}

export function isWorkingDay(date: string, holidays: string[]): boolean {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.includes(date);
}

function nextDate(date: string): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + DAY_MS).toISOString().slice(0, 10);
}

/** The EAT date n working days after the date of `iso`. */
export function addWorkingDaysDate(iso: ISODate, n: number, holidays: string[]): string {
  let d = eatDate(iso);
  let left = n;
  while (left > 0) {
    d = nextDate(d);
    if (isWorkingDay(d, holidays)) left--;
  }
  return d;
}

/** Settlement deadline: end of the n-th working day after the trade (23:59:59 EAT). */
export function settlementDeadline(tradeAt: ISODate, n: number, holidays: string[]): ISODate {
  return eatTime(addWorkingDaysDate(tradeAt, n, holidays), "23:59:59");
}

/** Advance the demo clock to the same time on the next working day. */
export function nextWorkingDay(iso: ISODate, holidays: string[]): ISODate {
  const time = new Date(new Date(iso).getTime() + EAT_OFFSET_MS).toISOString().slice(11, 19);
  return eatTime(addWorkingDaysDate(iso, 1, holidays), time);
}

/** Working days from a to b (b after a), counting b, not a. */
export function workingDaysBetween(a: ISODate, b: ISODate, holidays: string[]): number {
  let d = eatDate(a);
  const end = eatDate(b);
  let n = 0;
  while (d < end) {
    d = nextDate(d);
    if (isWorkingDay(d, holidays)) n++;
  }
  return n;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Nov 30, 2026" in EAT. */
export function formatDate(iso: ISODate): string {
  const [y, m, d] = eatDate(iso).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}
