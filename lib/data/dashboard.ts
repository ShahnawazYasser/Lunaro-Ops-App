import { supabaseAdmin } from "@/lib/supabase/server";
import { addDays, daysBetween, formatDate, karachiDateOf, monthRange, shiftMinutes, shiftMonth, todayInKarachi, weekdayMon0 } from "@/lib/dates";
import { deriveAttendance } from "@/lib/attendance";
import { appliesInMonth } from "@/lib/fixed-costs";
import { pkr, plural } from "@/lib/format";
import { expectedFromRow, issueLabel, needsReason, realIssues } from "@/lib/shift";
import {
  computeMoney,
  percentChange,
  venueBreakdown,
  type MoneyDepreciation,
  type VenueBreakdown,
} from "@/lib/dashboard-math";
import { check } from "./errors";

// Per-venue money for the month (Chunk 10). Kept under the old name
// `revenueByVenue`; revenue = booth sales + bookings (event venue) + payouts.
export type VenueRevenue = VenueBreakdown;

export interface AttendanceDayStatus {
  date: string;
  status: "present" | "absent" | "future";
}

// Per-employee attendance for the month, derived by lib/attendance.ts — the
// same rule the Attendance screen uses, so the dashboard needs no second fetch.
export interface AttendanceSummaryRow {
  id: string;
  name: string;
  daysPresent: number;
  days: AttendanceDayStatus[];
}

export interface OwedByEmployee {
  userId: string;
  name: string;
  amount: number;
}

export interface CategoryExpense {
  category: string;
  amount: number;
}

// Rent-coverage warning (Chunk 4): rent at a payout venue is deducted from
// whichever payout it lands in; uncovered = no payout with a known
// (hand-entered) payout_due in the selected month.
export interface RentCoverageItem {
  venueName: string;
  rentAmount: number;
  nextPayoutDue: string | null;
}

// Fixed costs that apply this month at a venue Lunaro pays flat, but have no
// expenses row yet. The owner posts them with one button.
export interface UnpostedFixedCost {
  name: string;
  venueName: string | null;
  amount: number;
}

export interface DailyRevenue {
  date: string;
  amount: number;
}

// ── Chunk 16 ────────────────────────────────────────────────────────────────

export interface CashHolder {
  userId: string;
  name: string;
  amount: number;
  shifts: number;
  oldestDate: string;
}

export interface BookingOwed {
  id: string;
  clientName: string;
  eventName: string | null;
  eventDate: string;
  balance: number;
  daysOverdue: number;
}

export interface UpcomingBooking {
  id: string;
  clientName: string;
  eventName: string | null;
  eventDate: string;
  balance: number;
}

export interface Shortfall {
  id: string;
  date: string;
  venueName: string;
  employeeName: string;
  amount: number;
  note: string | null;
}

export interface WeekdayRow {
  weekday: number; // 0 = Monday
  label: string;
  revenue: number;
  shifts: number;
  avgPerShift: number;
}

export interface StaffRow {
  userId: string;
  name: string;
  shifts: number;
  daysPresent: number;
  hours: number;
  sales: number;
  avgPerShift: number;
  shortfallTotal: number;
  lateEntries: number;
}

export interface PaperWarning {
  venueId: string;
  venueName: string;
  paperLeft: number;
  reorderAt: number;
  date: string;
}

export interface DowntimeRow {
  venueName: string;
  minutes: number;
  topIssue: string | null;
}

export interface AttentionItem {
  id: string;
  tone: "danger" | "gold";
  title: string;
  detail?: string;
  href?: string;
  // Done in place on the dashboard instead of opening another screen.
  action?: "count_fixed_costs";
}

export interface DashboardResponse {
  totalRevenue: number;
  totalExpenses: number;
  // ALL outstanding employee-paid expenses, whatever month they were incurred in.
  owedToEmployees: number;
  owedByEmployee: OwedByEmployee[];
  netProfit: number;
  freePrintsCount: number;
  wastePrints: number;
  // Cash-basis booking revenue: payments whose payment date is in the month.
  bookingRevenue: number;
  bookingPaymentsCount: number;
  // Payouts: gross in the month received; rent deducted counts once as an
  // expense (inside totalExpenses, not in expensesByCategory).
  payoutRevenue: number;
  payoutRent: number;
  payoutCyclesPaid: number;
  // This month's straight-line depreciation (non-cash).
  depreciation: number;
  revenueByVenue: VenueRevenue[];
  // Costs tied to no venue. netProfit = Σ venue profit − sharedExpenses − sharedDepreciation.
  sharedExpenses: number;
  sharedDepreciation: number;
  expensesByCategory: CategoryExpense[];
  attendance: AttendanceSummaryRow[];
  daysInMonth: number;
  rentCoverage: RentCoverageItem[];
  unpostedFixedCosts: UnpostedFixedCost[];
  // Booth sales per calendar day (shift entries only).
  dailyRevenue: DailyRevenue[];
  // Not in totalExpenses or netProfit — shown separately.
  ownerDraws: number;

  // Chunk 16
  cashToCollect: { total: number; byEmployee: CashHolder[] };
  receivables: { total: number; bookings: BookingOwed[] };
  upcomingBookings: UpcomingBooking[];
  shortfalls: { count: number; total: number; entries: Shortfall[] };
  unexplainedGaps: number;
  prints: { paid: number; free: number; waste: number; freeRate: number; wasteRate: number };
  byWeekday: WeekdayRow[];
  previous: { month: string; totalRevenue: number; totalExpenses: number; netProfit: number };
  change: { revenuePct: number | null; expensesPct: number | null; profitPct: number | null };
  staff: StaffRow[];
  paperWarnings: PaperWarning[];
  downtime: DowntimeRow[];
  needsAttention: AttentionItem[];
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Bookings whose event was more than this many days ago are no longer chased here.
const RECEIVABLE_LOOKBACK_DAYS = 120;
const CASH_HELD_ALERT_DAYS = 7;
const REIMBURSE_ALERT_DAYS = 14;
const MAX_ATTENTION = 6;

function bookingPaymentsIn(startDate: string, endDate: string) {
  // A payment counts in the month its own date falls in (cash basis). A
  // cancelled booking's money already received still counts.
  return supabaseAdmin
    .from("bookings")
    .select("advance_amount, advance_date, final_amount, final_date")
    .or(
      `and(advance_date.gte.${startDate},advance_date.lte.${endDate}),` +
        `and(final_date.gte.${startDate},final_date.lte.${endDate})`,
    );
}

// The owner dashboard for a "YYYY-MM" month. Caller has already checked the
// session is the owner and the month is valid.
export async function getDashboard(month: string): Promise<DashboardResponse> {
  const { startDate, endDate } = monthRange(month);
  const prevMonth = shiftMonth(month, -1);
  const prev = monthRange(prevMonth);
  const daysInMonth = Number(endDate.split("-")[2]);
  const todayStr = todayInKarachi();

  // Every query is independent, so they all run in one batch.
  const [
    { data: shifts, error: shiftErr },
    { data: expenseRows, error: expErr },
    { data: venues, error: venueErr },
    { data: bookingRows, error: bookingErr },
    { data: employees, error: empErr },
    { data: overrides, error: overErr },
    { data: depreciationRows, error: depErr },
    { data: recurringExpenses, error: recurErr },
    { data: payoutCycles, error: payoutErr },
    { data: owedRows, error: owedErr },
    { data: postedRows, error: postedErr },
    { data: assets, error: assetErr },
    { data: prevShifts, error: prevShiftErr },
    { data: prevExpenses, error: prevExpErr },
    { data: prevCycles, error: prevCycleErr },
    { data: prevBookings, error: prevBookingErr },
    { data: prevDepreciation, error: prevDepErr },
    { data: uncollected, error: uncollectedErr },
    { data: openBookings, error: openBookingErr },
    { data: paperRows, error: paperErr },
  ] = await Promise.all([
    // Shift entries for the month
    supabaseAdmin
      .from("shift_entries")
      .select(
        "id, user_id, entry_date, venue_id, cash_received, bank_received, total_prints, extra_prints, system_prints_500, system_prints_250, free_prints, waste_prints, clock_in, clock_out, price_charged, extra_price, no_sales, variance_reason, variance_note, issues, downtime_minutes, created_at, users!shift_entries_user_id_fkey(name)",
      )
      .gte("entry_date", startDate)
      .lte("entry_date", endDate),

    // All money out for the month (accrual: counts in the month of
    // expense_date). Owner draws come back too and are split out: they are
    // never business costs.
    supabaseAdmin
      .from("expenses")
      .select("amount, category, venue_id, is_owner_draw")
      .gte("expense_date", startDate)
      .lte("expense_date", endDate),

    supabaseAdmin.from("venues").select("id, name, collects_payments, paper_reorder_at"),

    bookingPaymentsIn(startDate, endDate),

    // Attendance: present = a shift row, unless an override says otherwise.
    supabaseAdmin.from("users").select("id, name, active").eq("role", "employee").order("name"),

    supabaseAdmin
      .from("attendance_overrides")
      .select("user_id, override_date, is_present")
      .gte("override_date", startDate)
      .lte("override_date", endDate),

    // This month's depreciation slice per asset (view's month = first day).
    supabaseAdmin.from("asset_depreciation").select("asset_id, amount").eq("month", startDate),

    supabaseAdmin
      .from("recurring_expenses")
      .select("id, name, amount, venue_id, active, starts_on, ends_on")
      .eq("active", true),

    // Payout cycles that matter: received this month (revenue), not yet
    // received (overdue alert), or due on/after the month start (rent coverage).
    supabaseAdmin
      .from("payout_cycles")
      .select("venue_id, payout_due, gross_amount, rent_deducted, received_on")
      .or(
        `and(received_on.gte.${startDate},received_on.lte.${endDate}),` +
          `received_on.is.null,payout_due.gte.${startDate}`,
      ),

    // Outstanding staff reimbursements, across ALL months.
    supabaseAdmin
      .from("expenses")
      .select("amount, expense_date, payer_user_id, payer:users!expenses_payer_user_id_fkey(name)")
      .eq("is_owner_draw", false)
      .eq("paid_by", "employee")
      .eq("reimbursement_status", "pending"),

    // Fixed costs already posted as an expense for this month.
    supabaseAdmin
      .from("expenses")
      .select("recurring_id")
      .eq("recurring_month", startDate)
      .not("recurring_id", "is", null),

    // Which venue each asset belongs to (for depreciation by venue).
    supabaseAdmin.from("assets").select("id, venue_id"),

    // Last month, for the "vs last month" comparison — same rules.
    supabaseAdmin
      .from("shift_entries")
      .select("venue_id, cash_received, bank_received, total_prints, extra_prints, system_prints_500, system_prints_250, clock_in, clock_out")
      .gte("entry_date", prev.startDate)
      .lte("entry_date", prev.endDate),
    supabaseAdmin
      .from("expenses")
      .select("amount, category, venue_id, is_owner_draw")
      .gte("expense_date", prev.startDate)
      .lte("expense_date", prev.endDate),
    supabaseAdmin
      .from("payout_cycles")
      .select("venue_id, gross_amount, rent_deducted, received_on")
      .gte("received_on", prev.startDate)
      .lte("received_on", prev.endDate),
    bookingPaymentsIn(prev.startDate, prev.endDate),
    supabaseAdmin.from("asset_depreciation").select("asset_id, amount").eq("month", prev.startDate),

    // Cash staff still hold, across ALL months.
    supabaseAdmin
      .from("shift_entries")
      .select("user_id, entry_date, cash_received, users!shift_entries_user_id_fkey(name)")
      .eq("cash_collected", false)
      .gt("cash_received", 0),

    // Bookings that may still owe money (recent past) or are coming up.
    supabaseAdmin
      .from("bookings")
      .select("id, client_name, event_name, event_date, amount_charged, advance_amount, final_amount")
      .neq("status", "cancelled")
      .gte("event_date", addDays(todayStr, -RECEIVABLE_LOOKBACK_DAYS))
      .lte("event_date", addDays(todayStr, 7))
      .order("event_date"),

    // Latest prints-left reading per venue (newest first; first per venue wins).
    supabaseAdmin
      .from("shift_entries")
      .select("venue_id, paper_left, entry_date")
      .not("paper_left", "is", null)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(300),
  ]);

  for (const e of [
    shiftErr, expErr, venueErr, bookingErr, empErr, overErr, depErr, recurErr, payoutErr, owedErr, postedErr,
    assetErr, prevShiftErr, prevExpErr, prevCycleErr, prevBookingErr, prevDepErr, uncollectedErr, openBookingErr, paperErr,
  ]) {
    check(e);
  }

  const shiftRows = shifts ?? [];
  const cycleRows = payoutCycles ?? [];
  const venueList = venues ?? [];
  const venueNameMap = new Map(venueList.map((v) => [v.id, v.name]));
  const payoutVenueIds = new Set(venueList.filter((v) => v.collects_payments).map((v) => v.id));
  const assetVenue = new Map((assets ?? []).map((a) => [a.id, a.venue_id]));
  const withVenue = (rows: { asset_id: string; amount: number }[] | null): MoneyDepreciation[] =>
    (rows ?? []).map((r) => ({ amount: r.amount, venue_id: assetVenue.get(r.asset_id) ?? null }));

  // ── Money: this month and last month, one rule set ───────────────────────
  const money = computeMoney({
    startDate,
    endDate,
    shifts: shiftRows,
    expenses: expenseRows ?? [],
    cycles: cycleRows,
    bookings: bookingRows ?? [],
    depreciation: withVenue(depreciationRows),
  });
  const prevMoney = computeMoney({
    startDate: prev.startDate,
    endDate: prev.endDate,
    shifts: prevShifts ?? [],
    expenses: prevExpenses ?? [],
    cycles: prevCycles ?? [],
    bookings: prevBookings ?? [],
    depreciation: withVenue(prevDepreciation),
  });

  const expensesByCategory: CategoryExpense[] = Array.from(money.expensesByCategory.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  // ── Owed to staff ────────────────────────────────────────────────────────
  let owedToEmployees = 0;
  const owedAgg = new Map<string, OwedByEmployee>();
  let staleOwedCount = 0;
  let staleOwedTotal = 0;
  for (const o of owedRows ?? []) {
    owedToEmployees += o.amount;
    if (daysBetween(o.expense_date, todayStr) > REIMBURSE_ALERT_DAYS) {
      staleOwedCount += 1;
      staleOwedTotal += o.amount;
    }
    if (!o.payer_user_id) continue;
    const row = owedAgg.get(o.payer_user_id) ?? { userId: o.payer_user_id, name: o.payer?.name ?? "Unknown", amount: 0 };
    row.amount += o.amount;
    owedAgg.set(o.payer_user_id, row);
  }
  const owedByEmployee = Array.from(owedAgg.values()).sort((a, b) => b.amount - a.amount);

  // ── Rent coverage and fixed costs ────────────────────────────────────────
  const rentCoverage: RentCoverageItem[] = [];
  for (const rec of recurringExpenses ?? []) {
    if (!appliesInMonth(rec, startDate, endDate)) continue;
    // Only payout venues can be "uncovered".
    if (!rec.venue_id || !payoutVenueIds.has(rec.venue_id)) continue;
    const venueCycles = cycleRows
      .filter((c) => c.venue_id === rec.venue_id && c.payout_due !== null)
      .sort((a, b) => a.payout_due!.localeCompare(b.payout_due!));
    const covered = venueCycles.some((c) => c.payout_due! >= startDate && c.payout_due! <= endDate);
    if (!covered) {
      const next = venueCycles.find((c) => c.payout_due! > endDate);
      rentCoverage.push({
        venueName: venueNameMap.get(rec.venue_id) ?? rec.venue_id,
        rentAmount: rec.amount,
        nextPayoutDue: next?.payout_due ?? null,
      });
    }
  }

  const postedIds = new Set((postedRows ?? []).map((r) => r.recurring_id));
  const unpostedFixedCosts: UnpostedFixedCost[] = [];
  for (const rec of recurringExpenses ?? []) {
    if (!appliesInMonth(rec, startDate, endDate)) continue;
    if (rec.venue_id && payoutVenueIds.has(rec.venue_id)) continue;
    if (postedIds.has(rec.id)) continue;
    unpostedFixedCosts.push({
      name: rec.name,
      venueName: rec.venue_id ? (venueNameMap.get(rec.venue_id) ?? rec.venue_id) : null,
      amount: rec.amount,
    });
  }

  // ── Shift-level figures ──────────────────────────────────────────────────
  let freePrintsCount = 0;
  let wastePrints = 0;
  let paidPrints = 0;
  const dailyAgg = new Map<string, number>();
  const weekday = WEEKDAY_LABELS.map((label, i) => ({ weekday: i, label, revenue: 0, shifts: 0, avgPerShift: 0 }));
  const shortfallEntries: Shortfall[] = [];
  let unexplainedGaps = 0;
  const staffAgg = new Map<string, { shifts: number; minutes: number; sales: number; shortfall: number; late: number }>();
  const downtimeAgg = new Map<string, { minutes: number; issues: Map<string, number> }>();

  for (const s of shiftRows) {
    const received = s.cash_received + s.bank_received;
    freePrintsCount += s.free_prints;
    wastePrints += s.waste_prints;
    paidPrints += s.total_prints + s.extra_prints + s.system_prints_500 + s.system_prints_250;
    dailyAgg.set(s.entry_date, (dailyAgg.get(s.entry_date) ?? 0) + received);

    const wd = weekday[weekdayMon0(s.entry_date)];
    wd.revenue += received;
    wd.shifts += 1;

    const expected = expectedFromRow(s);
    let shortBy = 0;
    if (s.variance_reason === "short") {
      shortBy = Math.max(0, expected - received);
      shortfallEntries.push({
        id: s.id,
        date: s.entry_date,
        venueName: venueNameMap.get(s.venue_id) ?? s.venue_id,
        employeeName: s.users?.name ?? "Unknown",
        amount: shortBy,
        note: s.variance_note,
      });
    } else if (!s.no_sales && !s.variance_reason && needsReason(received, expected)) {
      unexplainedGaps += 1;
    }

    const st = staffAgg.get(s.user_id) ?? { shifts: 0, minutes: 0, sales: 0, shortfall: 0, late: 0 };
    st.shifts += 1;
    st.minutes += shiftMinutes(s.clock_in, s.clock_out) ?? 0;
    st.sales += received;
    st.shortfall += shortBy;
    // Logged more than a day after the shift (Karachi calendar days).
    if (daysBetween(s.entry_date, karachiDateOf(s.created_at)) > 1) st.late += 1;
    staffAgg.set(s.user_id, st);

    const problems = realIssues(s.issues);
    if ((s.downtime_minutes ?? 0) > 0 || problems.length > 0) {
      const dt = downtimeAgg.get(s.venue_id) ?? { minutes: 0, issues: new Map<string, number>() };
      dt.minutes += s.downtime_minutes ?? 0;
      for (const p of problems) dt.issues.set(p, (dt.issues.get(p) ?? 0) + 1);
      downtimeAgg.set(s.venue_id, dt);
    }
  }
  for (const w of weekday) w.avgPerShift = w.shifts ? Math.round(w.revenue / w.shifts) : 0;

  const dailyRevenue: DailyRevenue[] = Array.from({ length: daysInMonth }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`;
    return { date, amount: dailyAgg.get(date) ?? 0 };
  });

  const printed = paidPrints + freePrintsCount + wastePrints;
  const prints = {
    paid: paidPrints,
    free: freePrintsCount,
    waste: wastePrints,
    freeRate: printed ? freePrintsCount / printed : 0,
    wasteRate: printed ? wastePrints / printed : 0,
  };

  shortfallEntries.sort((a, b) => b.amount - a.amount);
  const shortfalls = {
    count: shortfallEntries.length,
    total: shortfallEntries.reduce((s, e) => s + e.amount, 0),
    entries: shortfallEntries,
  };

  const downtime: DowntimeRow[] = [...downtimeAgg.entries()]
    .map(([venueId, d]) => {
      const top = [...d.issues.entries()].sort((a, b) => b[1] - a[1])[0];
      return { venueName: venueNameMap.get(venueId) ?? venueId, minutes: d.minutes, topIssue: top ? issueLabel(top[0]) : null };
    })
    .sort((a, b) => b.minutes - a.minutes);

  // ── Attendance and team ──────────────────────────────────────────────────
  const hadEntry = new Set(shiftRows.map((s) => s.user_id));
  const employeeRows = (employees ?? [])
    .filter((e) => e.active || hadEntry.has(e.id))
    .map((e) => ({ id: e.id, name: e.name }));

  const derivedAttendance = deriveAttendance(
    employeeRows,
    shiftRows.map((s) => ({ user_id: s.user_id, entry_date: s.entry_date })),
    overrides ?? [],
    month,
    todayStr,
  );
  const attendance: AttendanceSummaryRow[] = derivedAttendance.map((emp) => ({
    id: emp.id,
    name: emp.name,
    daysPresent: emp.days.filter((d) => d.status === "present").length,
    days: emp.days.map((d) => ({ date: d.date, status: d.status })),
  }));
  const presentBy = new Map(attendance.map((a) => [a.id, a.daysPresent]));

  const staff: StaffRow[] = employeeRows
    .map((e) => {
      const st = staffAgg.get(e.id) ?? { shifts: 0, minutes: 0, sales: 0, shortfall: 0, late: 0 };
      return {
        userId: e.id,
        name: e.name,
        shifts: st.shifts,
        daysPresent: presentBy.get(e.id) ?? 0,
        hours: Math.round((st.minutes / 60) * 10) / 10,
        sales: st.sales,
        avgPerShift: st.shifts ? Math.round(st.sales / st.shifts) : 0,
        shortfallTotal: st.shortfall,
        lateEntries: st.late,
      };
    })
    .sort((a, b) => b.sales - a.sales);

  // ── Money in motion ──────────────────────────────────────────────────────
  const holders = new Map<string, CashHolder>();
  for (const u of uncollected ?? []) {
    const h = holders.get(u.user_id) ?? {
      userId: u.user_id,
      name: u.users?.name ?? "Unknown",
      amount: 0,
      shifts: 0,
      oldestDate: u.entry_date,
    };
    h.amount += u.cash_received;
    h.shifts += 1;
    if (u.entry_date < h.oldestDate) h.oldestDate = u.entry_date;
    holders.set(u.user_id, h);
  }
  const cashHolders = [...holders.values()].sort((a, b) => b.amount - a.amount);
  const cashToCollect = { total: cashHolders.reduce((s, h) => s + h.amount, 0), byEmployee: cashHolders };

  const owedBookings: BookingOwed[] = [];
  const upcomingBookings: UpcomingBooking[] = [];
  for (const b of openBookings ?? []) {
    const balance = Math.max(0, b.amount_charged - (b.advance_amount ?? 0) - (b.final_amount ?? 0));
    if (b.event_date < todayStr) {
      if (balance > 0) {
        owedBookings.push({
          id: b.id,
          clientName: b.client_name,
          eventName: b.event_name,
          eventDate: b.event_date,
          balance,
          daysOverdue: daysBetween(b.event_date, todayStr),
        });
      }
    } else {
      upcomingBookings.push({ id: b.id, clientName: b.client_name, eventName: b.event_name, eventDate: b.event_date, balance });
    }
  }
  owedBookings.sort((a, b) => b.daysOverdue - a.daysOverdue);
  const receivables = { total: owedBookings.reduce((s, b) => s + b.balance, 0), bookings: owedBookings };

  const paperWarnings: PaperWarning[] = [];
  const seenVenue = new Set<string>();
  for (const p of paperRows ?? []) {
    if (seenVenue.has(p.venue_id) || p.paper_left === null) continue;
    seenVenue.add(p.venue_id);
    const v = venueList.find((x) => x.id === p.venue_id);
    if (v?.paper_reorder_at !== null && v?.paper_reorder_at !== undefined && p.paper_left <= v.paper_reorder_at) {
      paperWarnings.push({ venueId: v.id, venueName: v.name, paperLeft: p.paper_left, reorderAt: v.paper_reorder_at, date: p.entry_date });
    }
  }

  // ── Needs attention, most urgent first ───────────────────────────────────
  const attention: AttentionItem[] = [];
  if (unpostedFixedCosts.length > 0) {
    attention.push({
      id: "fixed-costs",
      tone: "gold",
      title: `${plural(unpostedFixedCosts.length, "fixed cost", "fixed costs")} not counted yet this month`,
      detail: `${pkr(unpostedFixedCosts.reduce((s, c) => s + c.amount, 0))}: ${unpostedFixedCosts.map((c) => c.name).join(", ")}`,
      action: "count_fixed_costs",
    });
  }
  for (const h of cashHolders) {
    const days = daysBetween(h.oldestDate, todayStr);
    if (days <= CASH_HELD_ALERT_DAYS) continue;
    attention.push({
      id: `cash-${h.userId}`,
      tone: "danger",
      title: `${h.name} is holding ${pkr(h.amount)}`,
      detail: `Oldest from ${days} days ago, ${plural(h.shifts, "shift", "shifts")}`,
      href: `/entries?filter=uncollected&user=${h.userId}`,
    });
  }
  if (receivables.bookings.length > 0) {
    attention.push({
      id: "receivables",
      tone: "danger",
      title: `Clients still owe ${pkr(receivables.total)}`,
      detail: `${plural(receivables.bookings.length, "past event", "past events")} not fully paid`,
      href: "/bookings",
    });
  }
  if (shortfalls.count > 0) {
    attention.push({
      id: "shortfalls",
      tone: "danger",
      title: `${plural(shortfalls.count, "shift", "shifts")} short this month`,
      detail: `${pkr(shortfalls.total)} missing in total`,
      href: "/entries?filter=short",
    });
  }
  for (const p of paperWarnings) {
    attention.push({
      id: `paper-${p.venueId}`,
      tone: "gold",
      title: `Paper running low at ${p.venueName}`,
      detail: `${p.paperLeft} prints left on ${formatDate(p.date)}`,
      href: "/entries",
    });
  }
  for (const c of cycleRows) {
    if (c.received_on || !c.payout_due || c.payout_due >= todayStr) continue;
    attention.push({
      id: `payout-${c.venue_id}-${c.payout_due}`,
      tone: "danger",
      title: `${venueNameMap.get(c.venue_id) ?? c.venue_id} payout not received`,
      detail: `It was due on ${formatDate(c.payout_due)}`,
      href: "/payouts",
    });
  }
  for (const r of rentCoverage) {
    attention.push({
      id: `rent-${r.venueName}`,
      tone: "danger",
      title: `Next ${r.venueName} payout may not cover rent`,
      detail: `${pkr(r.rentAmount)} rent, ${r.nextPayoutDue ? `next payout expected ${formatDate(r.nextPayoutDue)}` : "no payout date entered yet"}`,
      href: "/payouts",
    });
  }
  if (staleOwedCount > 0) {
    attention.push({
      id: "reimburse",
      tone: "gold",
      title: `${plural(staleOwedCount, "staff expense", "staff expenses")} waiting over 2 weeks`,
      detail: `${pkr(staleOwedTotal)} to pay back`,
      href: "/expenses?paidBy=owed",
    });
  }

  const revenueByVenue = venueBreakdown(money, venueNameMap);

  return {
    totalRevenue: money.totalRevenue,
    totalExpenses: money.totalExpenses,
    owedToEmployees,
    owedByEmployee,
    netProfit: money.netProfit,
    freePrintsCount,
    wastePrints,
    bookingRevenue: money.bookingRevenue,
    bookingPaymentsCount: money.bookingPaymentsCount,
    payoutRevenue: money.payoutRevenue,
    payoutRent: money.payoutRent,
    payoutCyclesPaid: money.payoutCyclesPaid,
    depreciation: money.depreciation,
    revenueByVenue,
    sharedExpenses: money.sharedExpenses,
    sharedDepreciation: money.sharedDepreciation,
    expensesByCategory,
    attendance,
    daysInMonth,
    rentCoverage,
    unpostedFixedCosts,
    dailyRevenue,
    ownerDraws: money.ownerDraws,

    cashToCollect,
    receivables,
    upcomingBookings,
    shortfalls,
    unexplainedGaps,
    prints,
    byWeekday: weekday,
    previous: {
      month: prevMonth,
      totalRevenue: prevMoney.totalRevenue,
      totalExpenses: prevMoney.totalExpenses,
      netProfit: prevMoney.netProfit,
    },
    change: {
      revenuePct: percentChange(money.totalRevenue, prevMoney.totalRevenue),
      expensesPct: percentChange(money.totalExpenses, prevMoney.totalExpenses),
      profitPct: percentChange(money.netProfit, prevMoney.netProfit),
    },
    staff,
    paperWarnings,
    downtime,
    needsAttention: attention.slice(0, MAX_ATTENTION),
  };
}
