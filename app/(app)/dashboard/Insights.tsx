"use client";

import { useState } from "react";
import Link from "next/link";
import { cx } from "@/components/cx";
import { formatDate, daysBetween } from "@/lib/dates";
import { pkr, plural } from "@/lib/format";
import type {
  AttentionItem,
  BookingOwed,
  CashHolder,
  DailyRevenue,
  DowntimeRow,
  OwedByEmployee,
  Shortfall,
  StaffRow,
  UpcomingBooking,
  WeekdayRow,
} from "@/lib/data/dashboard";
import { CardTitle, Chevron, Glass } from "./parts";

// ── Needs attention ─────────────────────────────────────────────────────────

export function NeedsAttention({
  items,
  counting,
  onCount,
}: {
  items: AttentionItem[];
  counting: boolean;
  onCount: () => void;
}) {
  if (items.length === 0) return null;
  return (
    <Glass className="relative overflow-hidden p-2 lg:p-3">
      <span className="absolute inset-y-0 left-0 w-1 bg-gold" aria-hidden="true" />
      <h2 className="px-3 pb-1 pt-2 text-base font-semibold leading-[22px]">Needs attention</h2>
      <ul>
        {items.map((item) => {
          const body = (
            <>
              <span
                className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", item.tone === "danger" ? "bg-danger" : "bg-gold")}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{item.title}</span>
                {item.detail && <span className="block truncate text-xs text-text-muted">{item.detail}</span>}
              </span>
            </>
          );
          if (item.action === "count_fixed_costs") {
            return (
              <li key={item.id} className="flex min-h-[44px] items-start gap-3 rounded-xl px-3 py-2.5">
                {body}
                <button
                  type="button"
                  disabled={counting}
                  onClick={onCount}
                  className="min-h-[36px] shrink-0 self-center rounded-lg bg-gold px-3 text-xs font-semibold text-bg disabled:opacity-60"
                >
                  {counting ? "Counting…" : "Count them"}
                </button>
              </li>
            );
          }
          return (
            <li key={item.id}>
              <Link
                href={item.href ?? "/dashboard"}
                className="flex min-h-[44px] items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-inset"
              >
                {body}
                <span className="self-center"><Chevron /></span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Glass>
  );
}

// ── Money in motion ─────────────────────────────────────────────────────────

function MotionCard({ title, amount, children }: { title: string; amount: number; children: React.ReactNode }) {
  return (
    <Glass className="p-5">
      <h2 className="text-sm font-semibold lg:text-base lg:leading-[22px]">{title}</h2>
      <p className="mt-2 font-display text-[22px] font-bold leading-[28px] tracking-[-0.01em] lg:text-[26px] lg:leading-[32px]">
        {pkr(amount)}
      </p>
      <div className="mt-3">{children}</div>
    </Glass>
  );
}

export function MoneyInMotion({
  cash,
  owedBookings,
  owedToStaff,
  owedByEmployee,
  today,
}: {
  cash: { total: number; byEmployee: CashHolder[] };
  owedBookings: { total: number; bookings: BookingOwed[] };
  owedToStaff: number;
  owedByEmployee: OwedByEmployee[];
  today: string;
}) {
  return (
    <div>
      <h2 className="mb-3 text-lg font-semibold leading-[24px] lg:mb-4">Money in motion</h2>
      <div className="grid gap-3 md:grid-cols-3 lg:gap-4">
        <MotionCard title="Cash to collect" amount={cash.total}>
          {cash.byEmployee.length === 0 ? (
            <p className="text-xs text-text-muted">Nobody is holding cash.</p>
          ) : (
            <ul className="space-y-1">
              {cash.byEmployee.map((h) => (
                <li key={h.userId} className="flex min-h-[44px] items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate">{h.name} · {pkr(h.amount)}</span>
                    <span className="block text-xs text-text-muted">
                      {plural(h.shifts, "shift", "shifts")}, oldest {plural(daysBetween(h.oldestDate, today), "day", "days")} ago
                    </span>
                  </span>
                  <Link
                    href={`/entries?filter=uncollected&user=${h.userId}`}
                    className="flex min-h-[36px] shrink-0 items-center rounded-lg border border-gold/45 px-3 text-xs font-semibold text-gold"
                  >
                    Collect
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </MotionCard>

        <MotionCard title="Clients still owe" amount={owedBookings.total}>
          {owedBookings.bookings.length === 0 ? (
            <p className="text-xs text-text-muted">Every past event is paid in full.</p>
          ) : (
            <ul className="space-y-1.5">
              {owedBookings.bookings.slice(0, 3).map((b) => (
                <li key={b.id} className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate">{b.clientName}</span>
                    <span className="block text-xs text-text-muted">
                      Event {formatDate(b.eventDate)}, {plural(b.daysOverdue, "day", "days")} ago
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold">{pkr(b.balance)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/bookings" className="mt-2 inline-flex min-h-[44px] items-center text-xs font-semibold text-gold">
            All bookings
          </Link>
        </MotionCard>

        <MotionCard title="Owed to staff" amount={owedToStaff}>
          {owedByEmployee.length === 0 ? (
            <p className="text-xs text-text-muted">Everyone is paid back.</p>
          ) : (
            <ul className="space-y-0.5">
              {owedByEmployee.map((o) => (
                <li key={o.userId} className="flex justify-between gap-3 text-xs text-text-muted">
                  <span className="truncate">{o.name}</span>
                  <span className="shrink-0">{pkr(o.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/expenses?paidBy=owed" className="mt-2 inline-flex min-h-[44px] items-center text-xs font-semibold text-gold">
            See what&apos;s not paid back
          </Link>
        </MotionCard>
      </div>
    </div>
  );
}

// ── Booth sales by day ──────────────────────────────────────────────────────

export function SalesChart({ daily, today }: { daily: DailyRevenue[]; today: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(1, ...daily.map((d) => d.amount));
  const n = daily.length;
  const ticks = [1, 8, 15, 22, 29].filter((d) => d <= n);
  const pickedDay = daily.find((d) => d.date === picked) ?? null;
  return (
    <Glass className="p-5 lg:p-6">
      <CardTitle
        aside={
          <span className="text-xs text-text-muted" aria-live="polite">
            {pickedDay ? `${formatDate(pickedDay.date)}: ${pkr(pickedDay.amount)}` : "Tap a day"}
          </span>
        }
      >
        Booth sales by day
      </CardTitle>
      <div className="flex h-[110px] items-end gap-[3px] lg:h-[160px] lg:gap-1.5">
        {daily.map((d) => (
          <button
            key={d.date}
            type="button"
            aria-label={`${formatDate(d.date)}: ${pkr(d.amount)}`}
            onClick={() => setPicked((p) => (p === d.date ? null : d.date))}
            onMouseEnter={() => setPicked(d.date)}
            className="flex h-full min-w-0 flex-1 items-end"
          >
            <span
              className={cx(
                "block w-full rounded-t-[4px]",
                d.date === today && "outline outline-2 outline-offset-1 outline-gold",
                picked === d.date && "opacity-80",
              )}
              style={
                d.amount > 0
                  ? { height: `${Math.max(4, (d.amount / max) * 100)}%`, background: "linear-gradient(to top, var(--color-gold-dark), var(--color-gold-light))" }
                  : { height: 14, background: "var(--color-surface-inset)" }
              }
            />
          </button>
        ))}
      </div>
      <div className="relative mt-2 h-4">
        {ticks.map((d) => (
          <span key={d} className="absolute text-xs text-text-muted" style={{ left: `${((d - 1) / n) * 100}%` }}>
            {d}
          </span>
        ))}
      </div>
    </Glass>
  );
}

// ── Best days ───────────────────────────────────────────────────────────────

export function BestDays({ rows }: { rows: WeekdayRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.avgPerShift));
  const best = rows.reduce((a, b) => (b.avgPerShift > a.avgPerShift ? b : a), rows[0]);
  return (
    <Glass className="p-5 lg:p-6">
      <CardTitle aside={<span className="text-xs text-text-muted">Average per shift</span>}>Best days</CardTitle>
      <ul className="space-y-2.5">
        {rows.map((r) => (
          <li key={r.weekday} className="flex items-center gap-3 text-sm">
            <span className="w-9 shrink-0 text-text-muted">{r.label}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-inset">
              <span
                className={cx("block h-full rounded-full", r === best && r.avgPerShift > 0 ? "bg-gold" : "bg-surface-raised")}
                style={{ width: `${(r.avgPerShift / max) * 100}%` }}
              />
            </span>
            <span className="w-[92px] shrink-0 text-right text-xs">
              {r.shifts > 0 ? pkr(r.avgPerShift) : <span className="text-text-muted">No shifts</span>}
            </span>
          </li>
        ))}
      </ul>
    </Glass>
  );
}

// ── Prints ──────────────────────────────────────────────────────────────────

function pct(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

export function PrintsCard({
  prints,
  downtime,
}: {
  prints: { paid: number; free: number; waste: number; freeRate: number; wasteRate: number };
  downtime: DowntimeRow[];
}) {
  const total = prints.paid + prints.free + prints.waste;
  const parts = [
    { label: "Paid", value: prints.paid, cls: "bg-gold" },
    { label: "Free", value: prints.free, cls: "bg-success" },
    { label: "Waste", value: prints.waste, cls: "bg-danger" },
  ];
  return (
    <Glass className="p-5 lg:p-6">
      <CardTitle aside={<span className="text-xs text-text-muted">Free {pct(prints.freeRate)} · Waste {pct(prints.wasteRate)}</span>}>
        Prints
      </CardTitle>
      {total === 0 ? (
        <p className="text-sm text-text-muted">No prints logged this month.</p>
      ) : (
        <>
          <div className="flex h-3 overflow-hidden rounded-full bg-surface-inset" aria-hidden="true">
            {parts.map((p) => (p.value > 0 ? <span key={p.label} className={p.cls} style={{ width: `${(p.value / total) * 100}%` }} /> : null))}
          </div>
          <ul className="mt-3 grid grid-cols-3 gap-2">
            {parts.map((p) => (
              <li key={p.label}>
                <span className="flex items-center gap-1.5 text-xs text-text-muted">
                  <span className={cx("h-2 w-2 rounded-full", p.cls)} aria-hidden="true" />
                  {p.label}
                </span>
                <span className="text-sm font-semibold">{p.value.toLocaleString("en-PK")}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-text-muted">Free and waste prints are tracked only. They are not taken off revenue.</p>
        </>
      )}
      {downtime.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <p className="mb-1 text-xs font-medium text-text-muted">Machine problems</p>
          <ul className="space-y-1">
            {downtime.map((d) => (
              <li key={d.venueName} className="flex justify-between gap-3 text-xs">
                <span className="truncate">{d.venueName}{d.topIssue ? ` · mostly ${d.topIssue.toLowerCase()}` : ""}</span>
                <span className="shrink-0 text-text-muted">{d.minutes > 0 ? `${d.minutes} min down` : "no downtime"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Glass>
  );
}

// ── Shortfalls ──────────────────────────────────────────────────────────────

export function ShortfallsCard({
  shortfalls,
  unexplainedGaps,
}: {
  shortfalls: { count: number; total: number; entries: Shortfall[] };
  unexplainedGaps: number;
}) {
  return (
    <Glass className="p-5 lg:p-6">
      <CardTitle aside={shortfalls.count > 0 ? <span className="text-xs font-semibold text-danger">{pkr(shortfalls.total)}</span> : undefined}>
        Shortfalls
      </CardTitle>
      {shortfalls.count === 0 ? (
        <p className="text-sm text-text-muted">No shortfalls this month.</p>
      ) : (
        <>
          <ul className="space-y-2">
            {shortfalls.entries.slice(0, 3).map((s) => (
              <li key={s.id} className="flex justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{s.employeeName} · {s.venueName}</span>
                  <span className="block truncate text-xs text-text-muted">
                    {formatDate(s.date)}{s.note ? `: ${s.note}` : ""}
                  </span>
                </span>
                <span className="shrink-0 font-semibold text-danger">{pkr(s.amount)}</span>
              </li>
            ))}
          </ul>
          <Link href="/entries?filter=short" className="mt-2 inline-flex min-h-[44px] items-center text-xs font-semibold text-gold">
            {shortfalls.count > 3 ? `All ${shortfalls.count} short shifts` : "Open entries"}
          </Link>
        </>
      )}
      {unexplainedGaps > 0 && (
        <p className="mt-2 text-xs text-text-muted">
          {plural(unexplainedGaps, "entry has", "entries have")} an unexplained gap between what was collected and what should have been.
        </p>
      )}
    </Glass>
  );
}

// ── Team ────────────────────────────────────────────────────────────────────

export function TeamTable({ rows }: { rows: StaffRow[] }) {
  return (
    <Glass className="p-5 lg:p-6">
      <CardTitle
        aside={
          <Link href="/attendance" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-gold">
            Open attendance
          </Link>
        }
      >
        Team
      </CardTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-text-muted">No staff found.</p>
      ) : (
        <>
          {/* Phone: one block per person */}
          <ul className="space-y-3 md:hidden">
            {rows.map((r) => (
              <li key={r.userId} className="rounded-xl bg-surface-inset p-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{r.name}</span>
                  <span className="text-sm font-semibold">{pkr(r.sales)}</span>
                </div>
                <p className="mt-1 text-xs text-text-muted">
                  {plural(r.daysPresent, "day", "days")} · {plural(r.shifts, "shift", "shifts")} · {r.hours} hrs
                  {r.shifts > 0 && ` · ${pkr(r.avgPerShift)} per shift`}
                </p>
                {(r.shortfallTotal > 0 || r.lateEntries > 0) && (
                  <p className="mt-1 text-xs">
                    {r.shortfallTotal > 0 && <span className="text-danger">Short {pkr(r.shortfallTotal)}</span>}
                    {r.shortfallTotal > 0 && r.lateEntries > 0 && <span className="text-text-muted"> · </span>}
                    {r.lateEntries > 0 && <span className="text-gold">{plural(r.lateEntries, "late entry", "late entries")}</span>}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {/* Wider screens: a table */}
          <table className="hidden w-full text-sm md:table">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="pb-2 font-medium">Name</th>
                <th className="pb-2 text-right font-medium">Days</th>
                <th className="pb-2 text-right font-medium">Hours</th>
                <th className="pb-2 text-right font-medium">Sales</th>
                <th className="pb-2 text-right font-medium">Per shift</th>
                <th className="pb-2 text-right font-medium">Short</th>
                <th className="pb-2 text-right font-medium">Late entries</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.userId} className="border-t border-border">
                  <td className="py-2.5 font-medium">{r.name}</td>
                  <td className="py-2.5 text-right">{r.daysPresent}</td>
                  <td className="py-2.5 text-right">{r.hours}</td>
                  <td className="py-2.5 text-right font-semibold">{pkr(r.sales)}</td>
                  <td className="py-2.5 text-right">{r.shifts > 0 ? pkr(r.avgPerShift) : "–"}</td>
                  <td className={cx("py-2.5 text-right", r.shortfallTotal > 0 && "text-danger")}>{r.shortfallTotal > 0 ? pkr(r.shortfallTotal) : "–"}</td>
                  <td className={cx("py-2.5 text-right", r.lateEntries > 0 && "text-gold")}>{r.lateEntries || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-text-muted">A late entry was logged more than a day after the shift.</p>
        </>
      )}
    </Glass>
  );
}

// ── Coming up ───────────────────────────────────────────────────────────────

export function ComingUp({ bookings }: { bookings: UpcomingBooking[] }) {
  return (
    <Glass className="p-5 lg:p-6">
      <CardTitle
        aside={
          <Link href="/bookings" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-gold">
            All bookings
          </Link>
        }
      >
        Coming up, next 7 days
      </CardTitle>
      {bookings.length === 0 ? (
        <p className="text-sm text-text-muted">No bookings in the next 7 days.</p>
      ) : (
        <ul className="space-y-2.5">
          {bookings.map((b) => (
            <li key={b.id} className="flex justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{b.clientName}{b.eventName ? ` · ${b.eventName}` : ""}</span>
                <span className="block text-xs text-text-muted">{formatDate(b.eventDate)}</span>
              </span>
              <span className={cx("shrink-0 text-xs", b.balance > 0 ? "text-gold" : "text-success")}>
                {b.balance > 0 ? `${pkr(b.balance)} still to come` : "Paid in full"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Glass>
  );
}
