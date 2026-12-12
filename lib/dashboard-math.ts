// Pure money maths for the dashboard (Chunks 10 and 16). No database access:
// lib/data/dashboard.ts loads the rows and hands them here, so the same rules
// produce this month's figures, last month's comparison and the per-venue
// breakdown, and the three can never disagree.

import { shiftMinutes } from "@/lib/dates";

export interface MoneyShift {
  venue_id: string;
  cash_received: number;
  bank_received: number;
  total_prints: number;
  extra_prints: number;
  system_prints_500: number;
  system_prints_250: number;
  clock_in: string | null;
  clock_out: string | null;
}

export interface MoneyExpense {
  amount: number;
  category: string;
  venue_id: string | null;
  is_owner_draw: boolean;
}

export interface MoneyCycle {
  venue_id: string;
  gross_amount: number | null;
  rent_deducted: number;
  received_on: string | null;
}

export interface MoneyBooking {
  advance_amount: number | null;
  advance_date: string | null;
  final_amount: number | null;
  final_date: string | null;
}

export interface MoneyDepreciation {
  amount: number;
  venue_id: string | null;
}

export interface MoneyInput {
  startDate: string;
  endDate: string;
  shifts: MoneyShift[];
  expenses: MoneyExpense[];
  cycles: MoneyCycle[];
  bookings: MoneyBooking[];
  depreciation: MoneyDepreciation[];
}

export interface VenueMoney {
  boothSales: number;
  bookings: number;
  payout: number;
  expenses: number;
  depreciation: number;
  shiftCount: number;
  payoutCycles: number;
  minutes: number;
  paidPrints: number;
}

export interface MoneyResult {
  totalRevenue: number;
  totalExpenses: number;
  depreciation: number;
  netProfit: number;
  shiftRevenue: number;
  bookingRevenue: number;
  bookingPaymentsCount: number;
  payoutRevenue: number;
  payoutRent: number;
  payoutCyclesPaid: number;
  ownerDraws: number;
  expensesByCategory: Map<string, number>;
  byVenue: Map<string, VenueMoney>;
  // Costs tied to no venue (company-wide): expenses with no venue and
  // depreciation of assets with no venue.
  sharedExpenses: number;
  sharedDepreciation: number;
}

// Booking payments have no venue of their own: they belong to the "event" venue.
export const BOOKINGS_VENUE_ID = "event";

const inRange = (d: string | null, start: string, end: string): d is string => !!d && d >= start && d <= end;

function blankVenue(): VenueMoney {
  return { boothSales: 0, bookings: 0, payout: 0, expenses: 0, depreciation: 0, shiftCount: 0, payoutCycles: 0, minutes: 0, paidPrints: 0 };
}

/**
 * Revenue, expenses and profit for one month, with the house rules:
 * shift revenue = cash + bank; bookings are cash basis (payment dates);
 * payouts count gross in the month received, rent deducted counts once as an
 * expense; a Rent expense row is skipped when its venue had a payout received
 * this month with rent deducted; owner draws are never a business cost.
 */
export function computeMoney(input: MoneyInput): MoneyResult {
  const { startDate, endDate } = input;
  const byVenue = new Map<string, VenueMoney>();
  const venue = (id: string) => {
    let v = byVenue.get(id);
    if (!v) byVenue.set(id, (v = blankVenue()));
    return v;
  };

  let shiftRevenue = 0;
  for (const s of input.shifts) {
    const received = s.cash_received + s.bank_received;
    shiftRevenue += received;
    const v = venue(s.venue_id);
    v.boothSales += received;
    v.shiftCount += 1;
    v.minutes += shiftMinutes(s.clock_in, s.clock_out) ?? 0;
    v.paidPrints += s.total_prints + s.extra_prints + s.system_prints_500 + s.system_prints_250;
  }

  let payoutRevenue = 0;
  let payoutRent = 0;
  let payoutCyclesPaid = 0;
  const rentFromPayoutVenueIds = new Set<string>();
  for (const c of input.cycles) {
    if (!inRange(c.received_on, startDate, endDate)) continue;
    const gross = c.gross_amount ?? 0;
    payoutRevenue += gross;
    payoutRent += c.rent_deducted;
    payoutCyclesPaid += 1;
    const v = venue(c.venue_id);
    v.payout += gross;
    v.payoutCycles += 1;
    // Rent taken out of a payout is that venue's cost.
    v.expenses += c.rent_deducted;
    if (c.rent_deducted > 0) rentFromPayoutVenueIds.add(c.venue_id);
  }

  let bookingRevenue = 0;
  let bookingPaymentsCount = 0;
  for (const b of input.bookings) {
    if (inRange(b.advance_date, startDate, endDate) && b.advance_amount) {
      bookingRevenue += b.advance_amount;
      bookingPaymentsCount += 1;
    }
    if (inRange(b.final_date, startDate, endDate) && b.final_amount) {
      bookingRevenue += b.final_amount;
      bookingPaymentsCount += 1;
    }
  }
  if (bookingRevenue > 0) venue(BOOKINGS_VENUE_ID).bookings += bookingRevenue;

  let totalExpenses = payoutRent;
  let ownerDraws = 0;
  let sharedExpenses = 0;
  const expensesByCategory = new Map<string, number>();
  for (const e of input.expenses) {
    if (e.is_owner_draw) {
      ownerDraws += e.amount; // not a business cost
      continue;
    }
    if (e.category === "Rent" && e.venue_id && rentFromPayoutVenueIds.has(e.venue_id)) continue;
    totalExpenses += e.amount;
    expensesByCategory.set(e.category, (expensesByCategory.get(e.category) ?? 0) + e.amount);
    if (e.venue_id) venue(e.venue_id).expenses += e.amount;
    else sharedExpenses += e.amount;
  }

  let depreciation = 0;
  let sharedDepreciation = 0;
  for (const d of input.depreciation) {
    depreciation += d.amount;
    if (d.venue_id) venue(d.venue_id).depreciation += d.amount;
    else sharedDepreciation += d.amount;
  }

  const totalRevenue = shiftRevenue + bookingRevenue + payoutRevenue;
  return {
    totalRevenue,
    totalExpenses,
    depreciation,
    netProfit: totalRevenue - totalExpenses - depreciation,
    shiftRevenue,
    bookingRevenue,
    bookingPaymentsCount,
    payoutRevenue,
    payoutRent,
    payoutCyclesPaid,
    ownerDraws,
    expensesByCategory,
    byVenue,
    sharedExpenses,
    sharedDepreciation,
  };
}

/** Change from the previous month, in whole percent; null when there's nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

// ── By venue (Chunk 10) ─────────────────────────────────────────────────────

export interface RevenuePart {
  label: "Booth sales" | "Bookings" | "Payout";
  amount: number;
}

export interface VenueBreakdown {
  venueId: string;
  venueName: string;
  revenue: number;
  revenueParts: RevenuePart[];
  expenses: number;
  depreciation: number;
  profit: number;
  shiftCount: number;
  payoutCycles: number;
  hours: number;
  paidPrints: number;
  // This venue's share of the shared costs, split by shifts worked. Only used
  // by the "Share out common costs" view; profit above is direct costs only.
  sharedAllocated: number;
}

const VENUE_ORDER = ["tc", "boxpine", "event", "lanes"];

export function venueBreakdown(money: MoneyResult, venueNames: Map<string, string>): VenueBreakdown[] {
  const rows: VenueBreakdown[] = [];
  for (const [venueId, v] of money.byVenue) {
    const revenue = v.boothSales + v.bookings + v.payout;
    if (revenue === 0 && v.expenses === 0 && v.depreciation === 0) continue;
    const revenueParts: RevenuePart[] = [];
    if (v.boothSales) revenueParts.push({ label: "Booth sales", amount: v.boothSales });
    if (v.bookings) revenueParts.push({ label: "Bookings", amount: v.bookings });
    if (v.payout) revenueParts.push({ label: "Payout", amount: v.payout });
    rows.push({
      venueId,
      venueName: venueNames.get(venueId) ?? (venueId === BOOKINGS_VENUE_ID ? "Events" : venueId),
      revenue,
      revenueParts,
      expenses: v.expenses,
      depreciation: v.depreciation,
      profit: revenue - v.expenses - v.depreciation,
      shiftCount: v.shiftCount,
      payoutCycles: v.payoutCycles,
      hours: Math.round((v.minutes / 60) * 10) / 10,
      paidPrints: v.paidPrints,
      sharedAllocated: 0,
    });
  }

  // Shared costs split by shifts worked, in whole rupees; the rounding
  // remainder goes to the venue with the most shifts so the parts add up.
  const shared = Math.round(money.sharedExpenses + money.sharedDepreciation);
  const totalShifts = rows.reduce((s, r) => s + r.shiftCount, 0);
  if (shared !== 0 && totalShifts > 0) {
    let given = 0;
    for (const r of rows) {
      r.sharedAllocated = Math.floor((shared * r.shiftCount) / totalShifts);
      given += r.sharedAllocated;
    }
    const largest = rows.reduce((a, b) => (b.shiftCount > a.shiftCount ? b : a));
    largest.sharedAllocated += shared - given;
  }

  rows.sort((a, b) => {
    const ia = VENUE_ORDER.indexOf(a.venueId);
    const ib = VENUE_ORDER.indexOf(b.venueId);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.venueName.localeCompare(b.venueName);
  });

  if (process.env.NODE_ENV !== "production") {
    const venueProfit = rows.reduce((s, r) => s + r.profit, 0);
    const sharedTotal = money.sharedExpenses + money.sharedDepreciation;
    if (Math.abs(venueProfit - sharedTotal - money.netProfit) > 0.01) {
      console.warn("[dashboard] venue profits minus shared costs don't equal net profit", {
        venueProfit,
        sharedTotal,
        netProfit: money.netProfit,
      });
    }
    const revenue = rows.reduce((s, r) => s + r.revenue, 0);
    if (Math.abs(revenue - money.totalRevenue) > 0.01) {
      console.warn("[dashboard] venue revenue doesn't add up to total revenue", { revenue, total: money.totalRevenue });
    }
  }

  return rows;
}
