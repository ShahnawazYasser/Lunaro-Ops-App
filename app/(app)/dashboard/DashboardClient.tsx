"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { cx } from "@/components/cx";
import MonthSwitcher from "@/components/MonthSwitcher";
import { formatMonthLabel, shiftMonth, todayInKarachi } from "@/lib/dates";
import { fetchJson, prefetch, useMonthData } from "@/lib/useMonthData";
import { pkr, plural } from "@/lib/format";
import type { DashboardResponse } from "@/lib/data/dashboard";
import { BarList, Glass, Skel, type BarRow } from "./parts";
import ByVenue, { ByVenueSkeleton } from "./ByVenue";
import {
  BestDays,
  ComingUp,
  MoneyInMotion,
  NeedsAttention,
  PrintsCard,
  SalesChart,
  ShortfallsCard,
  TeamTable,
} from "./Insights";

// ── Small building blocks ──────────────────────────────────────────────────

function LMark({ className }: { className?: string }) {
  return (
    <div
      className={cx("flex shrink-0 items-center justify-center font-display font-bold text-bg-deep", className)}
      style={{ background: "var(--gradient-gold)" }}
    >
      L
    </div>
  );
}

function PhotoStrip({ small }: { small?: boolean }) {
  return (
    <div
      className={cx("flex shrink-0 flex-col rounded-xl", small ? "gap-1.5 p-1.5" : "gap-2 p-2.5")}
      style={{ background: "var(--gradient-gold)" }}
      aria-hidden="true"
    >
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className={cx(
            "flex items-center justify-center rounded-[4px] bg-bg-deep",
            small ? "h-10 w-14" : "h-[62px] w-[88px]",
          )}
        >
          <div className={cx("rounded-full bg-gold-light", small ? "h-4 w-4" : "h-7 w-7")} />
        </div>
      ))}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-3 lg:space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <Glass className="p-5 lg:p-8"><Skel className="h-[200px] lg:h-[230px]" /></Glass>
      <div className="grid gap-3 md:grid-cols-3 lg:gap-4">
        <Glass className="p-5"><Skel className="h-[110px]" /></Glass>
        <Glass className="p-5"><Skel className="h-[110px]" /></Glass>
        <Glass className="p-5"><Skel className="h-[110px]" /></Glass>
      </div>
      <ByVenueSkeleton />
      <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        <Glass className="p-5"><Skel className="h-[160px]" /></Glass>
        <Glass className="p-5"><Skel className="h-[160px]" /></Glass>
      </div>
    </div>
  );
}

// "▲ 12% vs October". For expenses, going up is bad, so the colours flip.
function ChangeChip({ pct, prevMonth, upIsGood = true }: { pct: number | null; prevMonth: string; upIsGood?: boolean }) {
  if (pct === null) return null;
  const good = pct === 0 ? null : (pct > 0) === upIsGood;
  const prevName = formatMonthLabel(prevMonth).split(" ")[0];
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        good === null ? "bg-text-muted/15 text-text-muted" : good ? "bg-success/15 text-success" : "bg-danger/15 text-danger",
      )}
    >
      <span aria-hidden="true">{pct > 0 ? "▲" : pct < 0 ? "▼" : "■"}</span>
      {Math.abs(pct)}% vs {prevName}
    </span>
  );
}

// ── Component ──────────────────────────────────────────────────────────────

export default function DashboardClient({
  initial,
  initialMonth,
}: {
  initial: DashboardResponse;
  initialMonth: string;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [counting, setCounting] = useState(false);
  const [countError, setCountError] = useState<string | null>(null);

  const fetchMonth = useCallback(
    () => fetchJson<DashboardResponse>(`/api/dashboard?month=${month}`, "Failed to load dashboard"),
    [month],
  );
  const { data, error: loadError, refresh } = useMonthData(
    `dashboard:${month}`,
    fetchMonth,
    month === initialMonth ? initial : undefined,
  );
  const error = countError ?? loadError;

  // Once the screen is showing, quietly warm the previous month in the idle time
  // so the "←" button is instant.
  const hasData = data !== null;
  useEffect(() => {
    if (!hasData) return;
    const prev = shiftMonth(month, -1);
    const warm = () =>
      prefetch(`dashboard:${prev}`, () =>
        fetchJson<DashboardResponse>(`/api/dashboard?month=${prev}`, "Failed to load dashboard"),
      );
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(warm);
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(warm, 1500);
    return () => clearTimeout(id);
  }, [hasData, month]);

  // "Count them": posts this month's fixed costs as expenses (the route skips
  // anything already posted, so pressing twice is safe), then refreshes.
  const countFixedCosts = async () => {
    setCounting(true);
    setCountError(null);
    try {
      const res = await fetch("/api/recurring/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month }),
      });
      if (!res.ok) {
        const e = (await res.json()) as { error?: string };
        setCountError(e.error ?? "Couldn't count the fixed costs");
        return;
      }
      await refresh();
    } catch {
      setCountError("Could not reach server");
    } finally {
      setCounting(false);
    }
  };

  const today = todayInKarachi();
  const hasActivity =
    !!data &&
    (data.totalRevenue > 0 || data.totalExpenses > 0);
  // Depreciation alone doesn't count: it accrues every month with no entries.

  const payoutVenueNames = data ? data.revenueByVenue.filter((v) => v.payoutCycles > 0).map((v) => v.venueName) : [];
  const boothVenueNames = data ? data.revenueByVenue.filter((v) => v.shiftCount > 0).map((v) => v.venueName) : [];

  const boothSales = data ? data.totalRevenue - data.payoutRevenue - data.bookingRevenue : 0;
  const revenueRows: BarRow[] = data
    ? [
        { label: "Booth sales", sub: boothVenueNames.join(", ") || undefined, amount: boothSales },
        ...(data.payoutRevenue > 0
          ? [{
              label: "Venue payouts",
              sub: [plural(data.payoutCyclesPaid, "cycle", "cycles"), ...payoutVenueNames].join(" · "),
              amount: data.payoutRevenue,
            }]
          : []),
        ...(data.bookingRevenue > 0
          ? [{ label: "Booking payments", sub: plural(data.bookingPaymentsCount, "payment", "payments"), amount: data.bookingRevenue }]
          : []),
      ]
    : [];

  // Rent taken out of venue payouts is shown on the Rent row (it is counted
  // once, in totalExpenses) — merged into the Rent category if one exists.
  const expenseRows: BarRow[] = [];
  if (data) {
    const cats = data.expensesByCategory.map((c) => ({ ...c }));
    let rentSub: string | undefined;
    if (data.payoutRent > 0) {
      rentSub = `${payoutVenueNames.join(", ") || "Venue"}, from payout`;
      const rent = cats.find((c) => c.category === "Rent");
      if (rent) rent.amount += data.payoutRent;
      else cats.push({ category: "Rent", amount: data.payoutRent });
    }
    cats.sort((a, b) => b.amount - a.amount);
    for (const c of cats) {
      expenseRows.push({ label: c.category, sub: c.category === "Rent" ? rentSub : undefined, amount: c.amount });
    }
    if (data.depreciation > 0) {
      expenseRows.push({ label: "Depreciation", sub: "non-cash", amount: data.depreciation, muted: true });
    }
  }

  return (
    <div className="text-text">
      <main className="mx-auto w-full max-w-[1112px] px-4 pb-6 pt-5 lg:px-0 lg:pr-8 lg:pt-8">
        {/* Header */}
        <header className="mb-3 flex flex-col gap-3 lg:mb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <LMark className="h-8 w-8 rounded-[10px] text-base lg:hidden" />
            <h1 className="font-display text-[26px] font-semibold leading-[34px] tracking-[-0.01em] lg:text-[28px]">Dashboard</h1>
          </div>
          <MonthSwitcher variant="pill" label={formatMonthLabel(month)} onPrev={() => setMonth((m) => shiftMonth(m, -1))} onNext={() => setMonth((m) => shiftMonth(m, 1))} />
        </header>

        {error && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-[20px] border border-danger/50 bg-danger/15 px-4 py-3 text-sm text-danger lg:mb-4">
            <span>{error}</span>
            <button
              onClick={() => { setCountError(null); void refresh(); }}
              className="shrink-0 rounded-lg border border-danger/50 px-3 py-1.5 text-xs font-semibold"
            >
              Try again
            </button>
          </div>
        )}

        {!data && !error && <DashboardSkeleton />}

        {data && (
          <div className="space-y-3 lg:space-y-4">
            <NeedsAttention items={data.needsAttention} counting={counting} onCount={() => { void countFixedCosts(); }} />

            {!hasActivity ? (
              <>
                <Glass className="mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center">
                  <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-inset text-text-muted">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M3 13l3-8h12l3 8" /><path d="M3 13v6a1 1 0 001 1h16a1 1 0 001-1v-6h-5l-1 2h-4l-1-2z" />
                    </svg>
                  </span>
                  <h2 className="text-base font-semibold leading-[22px]">No entries this month yet</h2>
                  <p className="mt-1 text-sm text-text-muted">Sales, expenses and attendance show up here once a shift is logged.</p>
                  <Link
                    href="/entry"
                    className="mt-5 inline-flex min-h-[44px] items-center rounded-xl px-5 text-sm font-semibold text-bg-deep transition-opacity duration-150 hover:opacity-90"
                    style={{ background: "var(--gradient-gold)" }}
                  >
                    Add today&apos;s entry
                  </Link>
                </Glass>
                <MoneyInMotion
                  cash={data.cashToCollect}
                  owedBookings={data.receivables}
                  owedToStaff={data.owedToEmployees}
                  owedByEmployee={data.owedByEmployee}
                  today={today}
                />
                <ComingUp bookings={data.upcomingBookings} />
              </>
            ) : (
              <>
                {/* Hero */}
                <Glass className="p-5 lg:p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-xs font-medium text-text-muted">
                        <span className="h-2 w-2 rounded-full bg-gold" />
                        Net profit · {formatMonthLabel(month)}
                      </p>
                      <p
                        className={cx(
                          "mt-3 font-display text-[30px] font-bold leading-[34px] tracking-[-0.015em] lg:mt-4 lg:text-[56px] lg:font-extrabold lg:leading-[60px] lg:tracking-[-0.025em]",
                          data.netProfit < 0 && "text-danger",
                        )}
                      >
                        {data.netProfit < 0 ? "−" : ""}{pkr(Math.abs(data.netProfit))}
                      </p>
                      <div className="mt-2">
                        <ChangeChip pct={data.change.profitPct} prevMonth={data.previous.month} />
                      </div>
                    </div>
                    <div className="lg:hidden"><PhotoStrip small /></div>
                    <div className="hidden lg:block"><PhotoStrip /></div>
                  </div>
                  <div className="mt-6 grid grid-cols-3 gap-4 border-t border-border pt-5">
                    <div>
                      <p className="text-xs font-medium text-text-muted">Revenue</p>
                      <p className="mt-1 font-display text-[16px] font-bold leading-[22px] tracking-[-0.01em] lg:text-[22px] lg:leading-[26px]">{Math.round(data.totalRevenue).toLocaleString("en-PK")}</p>
                      <div className="mt-1 hidden sm:block"><ChangeChip pct={data.change.revenuePct} prevMonth={data.previous.month} /></div>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-text-muted">Cash expenses</p>
                      <p className="mt-1 font-display text-[16px] font-bold leading-[22px] tracking-[-0.01em] lg:text-[22px] lg:leading-[26px]">{Math.round(data.totalExpenses).toLocaleString("en-PK")}</p>
                      <div className="mt-1 hidden sm:block"><ChangeChip pct={data.change.expensesPct} prevMonth={data.previous.month} upIsGood={false} /></div>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-text-muted"><span className="lg:hidden">Deprec.</span><span className="hidden lg:inline">Depreciation</span></p>
                      <p className="mt-1 font-display text-[16px] font-bold leading-[22px] tracking-[-0.01em] text-text-muted lg:text-[22px] lg:leading-[26px]">{Math.round(data.depreciation).toLocaleString("en-PK")}</p>
                    </div>
                  </div>
                  {data.ownerDraws > 0 && (
                    <p className="mt-4 text-xs text-text-muted">Owner draws {pkr(data.ownerDraws)} (not counted as an expense)</p>
                  )}
                </Glass>

                <MoneyInMotion
                  cash={data.cashToCollect}
                  owedBookings={data.receivables}
                  owedToStaff={data.owedToEmployees}
                  owedByEmployee={data.owedByEmployee}
                  today={today}
                />

                <ByVenue
                  venues={data.revenueByVenue}
                  sharedExpenses={data.sharedExpenses}
                  sharedDepreciation={data.sharedDepreciation}
                  netProfit={data.netProfit}
                />

                <div className="grid gap-3 lg:grid-cols-[716fr_380fr] lg:gap-4">
                  <SalesChart daily={data.dailyRevenue} today={today} />
                  <BestDays rows={data.byWeekday} />
                </div>

                <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
                  <BarList
                    title="Revenue by source"
                    rows={revenueRows}
                    fill="gold"
                    footnote="Cash basis. Payouts count in the month received, not when the cycle ends."
                  />
                  <BarList title="Expenses by category" rows={expenseRows} fill="raised" />
                </div>

                <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
                  <PrintsCard prints={data.prints} downtime={data.downtime} />
                  <ShortfallsCard shortfalls={data.shortfalls} unexplainedGaps={data.unexplainedGaps} />
                </div>

                <TeamTable rows={data.staff} />
                <ComingUp bookings={data.upcomingBookings} />
              </>
            )}
          </div>
        )}
      </main>

    </div>
  );
}
