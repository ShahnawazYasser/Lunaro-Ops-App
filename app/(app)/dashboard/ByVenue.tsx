"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/cx";
import Badge from "@/components/Badge";
import { defer } from "@/lib/defer";
import { pkr, plural } from "@/lib/format";
import type { VenueBreakdown } from "@/lib/dashboard-math";
import { Glass, Skel, signedPkr } from "./parts";

type Mode = "direct" | "share";
const MODE_KEY = "lunaro:dashboard:venue-mode";

function readMode(): Mode {
  try {
    return window.localStorage.getItem(MODE_KEY) === "share" ? "share" : "direct";
  } catch {
    return "direct";
  }
}

function saveMode(mode: Mode) {
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Private mode or storage full: the choice just isn't remembered.
  }
}

function workLabel(v: VenueBreakdown): string | null {
  if (v.shiftCount > 0) {
    const hours = v.hours > 0 ? ` · ${v.hours.toLocaleString("en-PK", { maximumFractionDigits: 1 })} hrs` : "";
    return `${plural(v.shiftCount, "shift", "shifts")}${hours}`;
  }
  if (v.payoutCycles > 0) return plural(v.payoutCycles, "payout", "payouts");
  return null;
}

function VenueCard({ v, maxRevenue, mode }: { v: VenueBreakdown; maxRevenue: number; mode: Mode }) {
  const shared = mode === "share" ? v.sharedAllocated : 0;
  const expenses = v.expenses + v.depreciation + shared;
  const profit = v.profit - shared;
  const pill = workLabel(v);
  const revenueWidth = maxRevenue > 0 ? (v.revenue / maxRevenue) * 100 : 0;
  const expenseWidth = maxRevenue > 0 ? Math.min(100, (expenses / maxRevenue) * 100) : 0;

  return (
    <Glass className="p-5 lg:p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="truncate text-base font-semibold leading-[22px]">{v.venueName}</h3>
        {pill && <Badge tone="muted">{pill}</Badge>}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3">
        <div>
          <dt className="text-xs text-text-muted">Revenue</dt>
          <dd className="mt-0.5 text-sm font-semibold">{pkr(v.revenue)}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Expenses</dt>
          <dd className="mt-0.5 text-sm font-semibold">{pkr(expenses)}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-muted">Profit</dt>
          <dd className={cx("mt-0.5 text-sm font-semibold", profit < 0 ? "text-danger" : "text-success")}>{signedPkr(profit)}</dd>
        </div>
      </dl>

      <div className="mt-4 space-y-1.5" aria-hidden="true">
        <div className="h-2 overflow-hidden rounded-full bg-surface-inset">
          <div className="h-full rounded-full" style={{ width: `${revenueWidth}%`, background: "var(--gradient-gold)" }} />
        </div>
        <div className="h-[3px] overflow-hidden rounded-full bg-surface-inset">
          <div
            className={cx("h-full rounded-full", expenses > v.revenue ? "bg-danger" : "bg-surface-raised")}
            style={{ width: `${expenseWidth}%` }}
          />
        </div>
      </div>

      {v.revenueParts.length > 1 && (
        <ul className="mt-4 space-y-1">
          {v.revenueParts.map((p) => (
            <li key={p.label} className="flex justify-between gap-3 text-xs text-text-muted">
              <span>{p.label}</span>
              <span>{pkr(p.amount)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 space-y-0.5 text-xs text-text-muted">
        {v.depreciation > 0 && <p>Incl. {pkr(v.depreciation)} depreciation</p>}
        {shared > 0 && <p>Includes {pkr(shared)} of shared costs, split by shifts.</p>}
        {v.shiftCount > 0 && (
          <p>
            {pkr(Math.round(v.revenue / v.shiftCount))} per shift
            {v.hours > 0 && ` · ${pkr(Math.round(v.revenue / v.hours))} per hour`}
          </p>
        )}
      </div>
    </Glass>
  );
}

export function ByVenueSkeleton() {
  return (
    <div className="grid gap-3 lg:grid-cols-2 lg:gap-4" aria-hidden="true">
      {[0, 1].map((i) => (
        <Glass key={i} className="p-5"><Skel className="h-[150px]" /></Glass>
      ))}
    </div>
  );
}

export default function ByVenue({
  venues,
  sharedExpenses,
  sharedDepreciation,
  netProfit,
}: {
  venues: VenueBreakdown[];
  sharedExpenses: number;
  sharedDepreciation: number;
  netProfit: number;
}) {
  const [mode, setMode] = useState<Mode>("direct");
  // localStorage is browser-only, so the saved choice is read after mount.
  useEffect(() => defer(() => setMode(readMode())), []);

  if (venues.length === 0) return null;

  const choose = (m: Mode) => {
    setMode(m);
    saveMode(m);
  };
  const maxRevenue = Math.max(0, ...venues.map((v) => v.revenue));
  const sharedTotal = sharedExpenses + sharedDepreciation;
  const venueProfit = venues.reduce((s, v) => s + v.profit, 0);
  // When nobody worked a shift, shared costs can't be split, so the toggle is pointless.
  const canShare = sharedTotal > 0 && venues.some((v) => v.shiftCount > 0);

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold leading-[24px]">By venue</h2>
        {canShare && (
          <div className="flex rounded-xl border border-border p-1" role="radiogroup" aria-label="How to show shared costs">
            {(
              [
                ["direct", "Direct costs only"],
                ["share", "Share out common costs"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => choose(m)}
                className={cx(
                  "min-h-[44px] flex-1 rounded-lg px-3 text-xs font-medium transition-colors sm:min-h-[36px]",
                  mode === m ? "bg-gold/15 text-gold" : "text-text-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
        {venues.map((v) => (
          <VenueCard key={v.venueId} v={v} maxRevenue={maxRevenue} mode={canShare ? mode : "direct"} />
        ))}
      </div>

      {sharedTotal > 0 && (
        <Glass className="p-5 lg:p-6">
          <h3 className="text-base font-semibold leading-[22px]">Shared costs</h3>
          <p className="mt-1 text-xs text-text-muted">Costs not tied to one venue, like salaries or the software subscription.</p>
          {mode === "share" && canShare ? (
            <p className="mt-3 text-sm">
              All shared costs ({pkr(sharedTotal)}) are inside the venue figures above.
            </p>
          ) : (
            <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
              <span>Venue profit <span className="font-semibold">{signedPkr(venueProfit)}</span></span>
              <span className="text-text-muted">−</span>
              <span>Shared costs <span className="font-semibold">{pkr(sharedTotal)}</span></span>
              <span className="text-text-muted">=</span>
              <span>
                Net profit{" "}
                <span className={cx("font-semibold", netProfit < 0 ? "text-danger" : "text-success")}>{signedPkr(netProfit)}</span>
              </span>
            </p>
          )}
          {sharedDepreciation > 0 && (
            <p className="mt-2 text-xs text-text-muted">Includes {pkr(sharedDepreciation)} depreciation on equipment not tied to a venue.</p>
          )}
        </Glass>
      )}
    </div>
  );
}
