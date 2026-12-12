"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Button from "./Button";
import Card from "./Card";
import Chip from "./Chip";
import FormField, { MoneyField, InputStyles } from "./FormField";
import SectionLabel from "./SectionLabel";
import { SHIFT_EXPENSE_CATEGORIES } from "@/lib/categories";
import { hoursWorked, shiftMinutes, todayInKarachi } from "@/lib/dates";
import { defer } from "@/lib/defer";
import { clearEntryDraft } from "@/lib/entry-draft";
import { pkr } from "@/lib/format";
import {
  ISSUE_OPTIONS,
  UNUSUAL,
  VARIANCE_REASONS,
  entryPrices,
  expectedAmount,
  isVarianceReason,
  needsReason,
  reasonNeedsNote,
  realIssues,
  type IssueValue,
  type VarianceReason,
} from "@/lib/shift";

// ── Types ──────────────────────────────────────────────────────────────────

export interface Venue {
  id: string;
  name: string;
  /** Price per print the venue normally charges (pre-fills the form). */
  defaultPrice?: number | null;
}

export interface ExpenseValue {
  description: string;
  amount: string;
  category: string;
}

/** Every field of the shift entry form, as raw input values. */
export interface ShiftEntryFormValues {
  entryDate: string;
  clockIn: string;
  clockOut: string;
  venueId: string;
  eventName: string;
  totalPrints: string;
  extraPrints: string;
  systemPrints500: string;
  systemPrints250: string;
  freePrints: string;
  wastePrints: string;
  priceCharged: string;
  extraPrice: string;
  cashReceived: string;
  bankReceived: string;
  notes: string;
  noSales: boolean;
  varianceReason: string;
  varianceNote: string;
  customersServed: string;
  paperLeft: string;
  issues: string[];
  downtimeMinutes: string;
  expenses: ExpenseValue[];
}

/** Parsed, API-shaped payload handed to the submit handler. */
export interface ShiftEntryPayload {
  entryDate: string;
  clockIn: string | null;
  clockOut: string | null;
  venueId: string;
  eventName: string | null;
  totalPrints: number;
  extraPrints: number;
  systemPrints500: number;
  systemPrints250: number;
  freePrints: number;
  wastePrints: number;
  // The price this shift is checked against. Never revenue: revenue stays
  // exactly cash_received + bank_received.
  priceCharged: number | null;
  extraPrice: number | null;
  cashReceived: number;
  bankReceived: number;
  notes: string | null;
  noSales: boolean;
  varianceReason: VarianceReason | null;
  varianceNote: string | null;
  customersServed: number | null;
  paperLeft: number | null;
  issues: IssueValue[];
  downtimeMinutes: number | null;
  expenses: { description: string; amount: number; category: string }[];
}

interface Props {
  venues: Venue[];
  initialValues: ShiftEntryFormValues;
  submitLabel: string;
  submittingLabel?: string;
  /** Parent-owned in-flight state — disables the submit button. */
  submitting: boolean;
  /** Fully read-only: every input disabled, submit hidden. */
  disabled?: boolean;
  /** Owner edit locks the date — it's part of the entry's identity. */
  dateReadOnly?: boolean;
  /**
   * "staff" = every rule the server enforces on a staff save (clock times,
   * price, a reason for a big gap). "owner" = the owner's edit, which may
   * leave those blank on old rows.
   */
  mode?: "staff" | "owner";
  /** Earliest / latest date the picker offers (YYYY-MM-DD). */
  minDate?: string;
  maxDate?: string;
  /** When set, unsaved input is kept in this tab under this key. */
  draftKey?: string;
  onSubmit: (payload: ShiftEntryPayload) => void | Promise<void>;
  /** Form-level messages the parent should surface (e.g. a toast). */
  onError: (message: string) => void;
  /** Fired when the user changes the date (parent may clear a stale banner). */
  onDateChange?: () => void;
}

// ── Helpers ────────────────────────────────────────────────────────────────

export function blankShiftEntryValues(): ShiftEntryFormValues {
  return {
    entryDate: todayInKarachi(),
    clockIn: "",
    clockOut: "",
    venueId: "",
    eventName: "",
    totalPrints: "",
    extraPrints: "",
    systemPrints500: "",
    systemPrints250: "",
    freePrints: "",
    wastePrints: "",
    priceCharged: "",
    extraPrice: "",
    cashReceived: "",
    bankReceived: "",
    notes: "",
    noSales: false,
    varianceReason: "",
    varianceNote: "",
    customersServed: "",
    paperLeft: "",
    issues: [],
    downtimeMinutes: "",
    expenses: [{ description: "", amount: "", category: "Operational" }],
  };
}

/** A saved shift row (as the entry APIs return it), in the shape the form edits. */
export interface ShiftRowForForm {
  entry_date: string;
  venue_id: string;
  event_name: string | null;
  clock_in: string | null;
  clock_out: string | null;
  total_prints: number;
  extra_prints: number;
  system_prints_500: number;
  system_prints_250: number;
  free_prints: number;
  waste_prints: number;
  price_charged: number | null;
  extra_price?: number | null;
  cash_received: number;
  bank_received: number;
  notes: string | null;
  no_sales?: boolean | null;
  variance_reason?: string | null;
  variance_note?: string | null;
  customers_served?: number | null;
  paper_left?: number | null;
  issues?: string[] | null;
  downtime_minutes?: number | null;
  entry_expenses: { description: string | null; amount: number; category: string }[];
}

export function rowToFormValues(row: ShiftRowForForm): ShiftEntryFormValues {
  const expenses = row.entry_expenses.map((e) => ({
    description: e.description ?? "",
    amount: String(e.amount),
    category: e.category,
  }));
  const opt = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
  return {
    entryDate: row.entry_date,
    clockIn: row.clock_in?.slice(0, 5) ?? "",
    clockOut: row.clock_out?.slice(0, 5) ?? "",
    venueId: row.venue_id,
    eventName: row.event_name ?? "",
    totalPrints: String(row.total_prints),
    extraPrints: String(row.extra_prints),
    systemPrints500: String(row.system_prints_500),
    systemPrints250: String(row.system_prints_250),
    freePrints: String(row.free_prints),
    wastePrints: String(row.waste_prints),
    priceCharged: opt(row.price_charged),
    extraPrice: opt(row.extra_price),
    cashReceived: String(row.cash_received),
    bankReceived: String(row.bank_received),
    notes: row.notes ?? "",
    noSales: row.no_sales === true,
    varianceReason: row.variance_reason ?? "",
    varianceNote: row.variance_note ?? "",
    customersServed: opt(row.customers_served),
    paperLeft: opt(row.paper_left),
    issues: row.issues ?? [],
    downtimeMinutes: opt(row.downtime_minutes),
    expenses: expenses.length > 0 ? expenses : [{ description: "", amount: "", category: "Operational" }],
  };
}

function parseNum(val: string): number {
  const n = parseFloat(val);
  return isNaN(n) || n < 0 ? 0 : n;
}

function optionalNum(val: string): number | null {
  if (val.trim() === "") return null;
  const n = parseFloat(val);
  return isNaN(n) ? null : n;
}

function half(price: string): string {
  const n = parseFloat(price);
  return isNaN(n) || n <= 0 ? "" : String(Math.round((n / 2) * 100) / 100);
}

function isDraftShape(v: unknown): v is ShiftEntryFormValues {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o.venueId === "string" && typeof o.entryDate === "string" && Array.isArray(o.expenses) && Array.isArray(o.issues);
}

type FieldKey = keyof ShiftEntryFormValues | "form";
type Errors = Partial<Record<FieldKey, string>>;

const NEGATIVE_MSG = "Can't be a negative number";

interface Derived {
  paidPrints: number;
  expected: number;
  received: number;
  expTotal: number;
  difference: number;
  gapNeedsReason: boolean;
  reason: VarianceReason | "";
  prices: { price: number; extra: number };
}

function derive(form: ShiftEntryFormValues): Derived {
  const tp = parseNum(form.totalPrints);
  const ep = parseNum(form.extraPrints);
  const s5 = parseNum(form.systemPrints500);
  const s2 = parseNum(form.systemPrints250);
  const priceCharged = optionalNum(form.priceCharged);
  const extraPrice = optionalNum(form.extraPrice);
  const expected = form.noSales
    ? 0
    : expectedAmount({ totalPrints: tp, extraPrints: ep, systemPrints500: s5, systemPrints250: s2, priceCharged, extraPrice });
  const received = form.noSales ? 0 : parseNum(form.cashReceived) + parseNum(form.bankReceived);
  const gapNeedsReason = !form.noSales && needsReason(received, expected);

  // An event with nothing taken on the day is almost always prepaid.
  let reason: VarianceReason | "" = isVarianceReason(form.varianceReason) ? form.varianceReason : "";
  if (!reason && gapNeedsReason && form.venueId === "event" && received === 0) reason = "event_prepaid";

  return {
    paidPrints: tp + ep + s5 + s2,
    expected,
    received,
    expTotal: form.expenses.reduce((sum, e) => sum + parseNum(e.amount), 0),
    difference: received - expected,
    gapNeedsReason,
    reason,
    prices: entryPrices(priceCharged, extraPrice),
  };
}

function validate(
  form: ShiftEntryFormValues,
  d: Derived,
  strict: boolean,
  minDate: string | undefined,
  maxDate: string | undefined,
): { errors: Errors; expenseErrors: Record<number, string> } {
  const errors: Errors = {};

  if (!form.venueId) errors.venueId = "Pick a venue.";
  if (!form.entryDate) errors.entryDate = "Pick a date.";
  else if ((minDate && form.entryDate < minDate) || (maxDate && form.entryDate > maxDate)) {
    errors.entryDate = minDate ? "You can only log today or yesterday." : "The date can't be in the future.";
  }
  if (form.venueId === "event" && !form.eventName.trim()) errors.eventName = "Enter the event name.";

  if (form.clockIn && form.clockOut && !hoursWorked(form.clockIn, form.clockOut)) {
    errors.clockOut = "Check the times.";
  }
  if (strict && !form.clockIn) errors.clockIn = "Enter your clock in time.";
  if (strict && !form.clockOut && !errors.clockOut) errors.clockOut = "Enter your clock out time.";

  const numeric: (keyof ShiftEntryFormValues)[] = [
    "totalPrints", "extraPrints", "systemPrints500", "systemPrints250", "freePrints", "wastePrints",
    "cashReceived", "bankReceived", "extraPrice", "customersServed", "paperLeft", "downtimeMinutes",
  ];
  for (const key of numeric) {
    const raw = form[key];
    if (typeof raw === "string" && raw.trim() !== "" && parseFloat(raw) < 0) errors[key] = NEGATIVE_MSG;
  }

  if (form.priceCharged.trim() !== "" && !(parseFloat(form.priceCharged) > 0)) {
    errors.priceCharged = "Must be more than 0.";
  } else if (strict && !form.noSales && d.paidPrints > 0 && form.priceCharged.trim() === "") {
    errors.priceCharged = "Enter the price per print.";
  }

  if (form.noSales) {
    if (!form.notes.trim()) errors.notes = "Say why there were no sales (e.g. Mall closed, Printer down).";
  } else {
    const nothing =
      d.paidPrints === 0 && parseNum(form.freePrints) === 0 && parseNum(form.wastePrints) === 0 && d.received === 0;
    if (strict && nothing) errors.form = "Nothing entered. If there were no sales, switch on 'No sales today'.";
    if (strict && d.gapNeedsReason && !d.reason) errors.varianceReason = "Pick why it's different.";
    if (d.reason && reasonNeedsNote(d.reason) && !form.varianceNote.trim()) {
      errors.varianceNote = "Add a short note about what happened.";
    }
  }

  const expenseErrors: Record<number, string> = {};
  form.expenses.forEach((exp, i) => {
    if (exp.amount.trim() !== "" && parseFloat(exp.amount) < 0) expenseErrors[i] = NEGATIVE_MSG;
  });

  return { errors, expenseErrors };
}

/** Things that are allowed but unusual enough to ask "are you sure?". */
function unusualThings(form: ShiftEntryFormValues, d: Derived): string[] {
  const out: string[] = [];
  if (form.noSales) return out;
  if (d.paidPrints > UNUSUAL.prints) out.push(`${d.paidPrints} paid prints in one shift`);
  if (d.received > UNUSUAL.received) out.push(`${pkr(d.received)} received in one shift`);
  const freeWaste = parseNum(form.freePrints) + parseNum(form.wastePrints);
  if (freeWaste > 0 && freeWaste > d.paidPrints) out.push("More free and wasted prints than paid prints");
  const mins = shiftMinutes(form.clockIn, form.clockOut);
  if (mins !== null && mins > UNUSUAL.shiftMinutes) out.push(`A shift of ${Math.round(mins / 6) / 10} hours`);
  return out;
}

function toPayload(form: ShiftEntryFormValues, d: Derived): ShiftEntryPayload {
  const issues = form.issues.filter((i): i is IssueValue => ISSUE_OPTIONS.some((o) => o.value === i));
  const hadProblem = realIssues(issues).length > 0;
  const zeroIfNoSales = (v: string) => (form.noSales ? 0 : parseNum(v));
  const intOrNull = (v: string) => {
    const n = optionalNum(v);
    return n === null ? null : Math.round(n);
  };
  const reason = form.noSales || !d.reason ? null : d.reason;
  return {
    entryDate: form.entryDate,
    clockIn: form.clockIn || null,
    clockOut: form.clockOut || null,
    venueId: form.venueId,
    eventName: form.eventName.trim() || null,
    totalPrints: zeroIfNoSales(form.totalPrints),
    extraPrints: zeroIfNoSales(form.extraPrints),
    systemPrints500: zeroIfNoSales(form.systemPrints500),
    systemPrints250: zeroIfNoSales(form.systemPrints250),
    freePrints: zeroIfNoSales(form.freePrints),
    wastePrints: zeroIfNoSales(form.wastePrints),
    priceCharged: optionalNum(form.priceCharged),
    extraPrice: optionalNum(form.extraPrice),
    cashReceived: zeroIfNoSales(form.cashReceived),
    bankReceived: zeroIfNoSales(form.bankReceived),
    notes: form.notes.trim() || null,
    noSales: form.noSales,
    varianceReason: reason,
    varianceNote: reason ? form.varianceNote.trim() || null : null,
    customersServed: intOrNull(form.customersServed),
    paperLeft: intOrNull(form.paperLeft),
    issues,
    downtimeMinutes: hadProblem ? intOrNull(form.downtimeMinutes) : null,
    expenses: form.expenses
      .filter((e) => e.description.trim() && parseNum(e.amount) > 0)
      .map((e) => ({ description: e.description.trim(), amount: parseNum(e.amount), category: e.category })),
  };
}

// ── Form ───────────────────────────────────────────────────────────────────

export default function ShiftEntryForm({
  venues,
  initialValues,
  submitLabel,
  submittingLabel = "Saving…",
  submitting,
  disabled = false,
  dateReadOnly = false,
  mode = "staff",
  minDate,
  maxDate,
  draftKey,
  onSubmit,
  onError,
  onDateChange,
}: Props) {
  const strict = mode === "staff";
  const [form, setForm] = useState<ShiftEntryFormValues>(initialValues);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [restored, setRestored] = useState(false);
  const [confirmList, setConfirmList] = useState<string[] | null>(null);
  // The extra-print price follows half the print price until it's typed in.
  const [extraTouched, setExtraTouched] = useState(initialValues.extraPrice !== "");
  // null = follow the clock-out field; true/false once tapped.
  const [endOpen, setEndOpen] = useState<boolean | null>(null);

  // Set once the saved draft has been looked at, so the first render can't
  // overwrite it before it is read.
  const draftChecked = useRef(false);

  // Restore an unsent entry from this tab (e.g. after the page reloaded).
  useEffect(() => {
    if (!draftKey) return;
    return defer(() => {
      draftChecked.current = true;
      try {
        const raw = sessionStorage.getItem(draftKey);
        if (!raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (!isDraftShape(parsed)) return;
        setForm({ ...blankShiftEntryValues(), ...parsed });
        setExtraTouched(parsed.extraPrice !== "" && parsed.extraPrice !== half(parsed.priceCharged));
        setRestored(true);
      } catch {
        // Unreadable draft: start fresh.
      }
    });
  }, [draftKey]);

  // Keep the draft up to date while the form differs from where it started.
  useEffect(() => {
    if (!draftKey || !draftChecked.current) return;
    try {
      if (JSON.stringify(form) === JSON.stringify(initialValues)) sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey, JSON.stringify(form));
    } catch {
      // Storage full or blocked: the form still works, just without a draft.
    }
  }, [form, draftKey, initialValues]);

  const d = useMemo(() => derive(form), [form]);
  const { errors, expenseErrors } = useMemo(
    () => validate(form, d, strict, minDate, maxDate),
    [form, d, strict, minDate, maxDate],
  );
  const hasErrors = Object.keys(errors).length > 0 || Object.keys(expenseErrors).length > 0;
  const show = (key: FieldKey) => (submitAttempted ? errors[key] : undefined);

  const setField = useCallback(
    <K extends keyof ShiftEntryFormValues>(key: K, value: ShiftEntryFormValues[K]) => {
      setForm((f) => ({ ...f, [key]: value }));
    },
    [],
  );

  const pickVenue = (venueId: string) => {
    const venue = venues.find((v) => v.id === venueId);
    setForm((f) => {
      const next = { ...f, venueId };
      // Pre-fill this venue's usual price; the attendant can still change it.
      if (venue?.defaultPrice && venue.defaultPrice > 0) {
        next.priceCharged = String(venue.defaultPrice);
        if (!extraTouched) next.extraPrice = half(next.priceCharged);
      }
      return next;
    });
  };

  const setPrice = (value: string) => {
    setForm((f) => ({ ...f, priceCharged: value, extraPrice: extraTouched ? f.extraPrice : half(value) }));
  };

  const toggleIssue = (value: IssueValue) => {
    setForm((f) => {
      const has = f.issues.includes(value);
      let issues: string[];
      if (value === "none") issues = has ? [] : ["none"];
      else issues = has ? f.issues.filter((i) => i !== value) : [...f.issues.filter((i) => i !== "none"), value];
      return { ...f, issues };
    });
  };

  const setExpenseField = (index: number, key: keyof ExpenseValue, value: string) => {
    setForm((f) => {
      const expenses = [...f.expenses];
      expenses[index] = { ...expenses[index], [key]: value };
      return { ...f, expenses };
    });
  };

  const addExpense = () =>
    setForm((f) => ({
      ...f,
      expenses: [...f.expenses, { description: "", amount: "", category: "Operational" }],
    }));

  const removeExpense = (index: number) =>
    setForm((f) => {
      const expenses = f.expenses.filter((_, i) => i !== index);
      return {
        ...f,
        expenses: expenses.length ? expenses : [{ description: "", amount: "", category: "Operational" }],
      };
    });

  const startOver = () => {
    if (draftKey) clearEntryDraft(draftKey);
    setForm(initialValues);
    setExtraTouched(initialValues.extraPrice !== "");
    setRestored(false);
    setSubmitAttempted(false);
  };

  const send = async () => {
    setConfirmList(null);
    await onSubmit(toPayload(form, d));
  };

  const handleSubmit = async () => {
    setSubmitAttempted(true);
    if (hasErrors) {
      onError(errors.form ?? "Fix the fields marked in red.");
      // Bring the first problem into view.
      setTimeout(() => {
        document.querySelector('[data-invalid="true"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 0);
      return;
    }
    const unusual = unusualThings(form, d);
    if (unusual.length > 0) {
      setConfirmList(unusual);
      return;
    }
    await send();
  };

  const worked = hoursWorked(form.clockIn, form.clockOut);
  const endSectionOpen = endOpen ?? Boolean(form.clockOut);
  const hadProblem = realIssues(form.issues).length > 0;
  const { price, extra } = d.prices;

  return (
    <div className="space-y-5">
      {restored && (
        <Card size="sm" className="flex items-center justify-between gap-3 text-sm">
          <span className="text-text-muted">We kept the entry you hadn&apos;t sent yet.</span>
          <Button variant="secondary" size="sm" onClick={startOver}>
            Start over
          </Button>
        </Card>
      )}

      {/* ── Shift Details ───────────────────────────────────── */}
      <Section title="Shift Details">
        <FormField label="Venue" error={show("venueId")}>
          {venues.length === 0 ? (
            <p className="text-sm text-danger">No venues set up. Ask the owner.</p>
          ) : (
            <select
              value={form.venueId}
              disabled={disabled}
              onChange={(e) => pickVenue(e.target.value)}
              className="input-base w-full"
            >
              <option value="">Select venue…</option>
              {venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          )}
        </FormField>

        {form.venueId === "event" && (
          <FormField label="Event Name" error={show("eventName")}>
            <input
              type="text"
              placeholder="e.g. Ayan's Wedding"
              value={form.eventName}
              disabled={disabled}
              onChange={(e) => setField("eventName", e.target.value)}
              className="input-base w-full"
            />
          </FormField>
        )}

        <FormField label="Date" error={show("entryDate")}>
          <div className="min-w-0 overflow-hidden">
            <input
              type="date"
              value={form.entryDate}
              min={minDate}
              max={maxDate}
              disabled={disabled || dateReadOnly}
              onChange={(e) => {
                setField("entryDate", e.target.value);
                onDateChange?.();
              }}
              className="input-base w-full"
            />
          </div>
          {dateReadOnly && <p className="text-xs mt-1 text-text-muted">The date can&apos;t be changed here</p>}
        </FormField>

        <div className="grid grid-cols-2 gap-3">
          <FormField label="Clock In" error={show("clockIn")}>
            <div className="min-w-0 overflow-hidden">
              <input
                type="time"
                value={form.clockIn}
                disabled={disabled}
                onChange={(e) => setField("clockIn", e.target.value)}
                className="input-base w-full"
              />
            </div>
          </FormField>
          <FormField label="Clock Out" error={show("clockOut")}>
            <div className="min-w-0 overflow-hidden">
              <input
                type="time"
                value={form.clockOut}
                disabled={disabled}
                onChange={(e) => setField("clockOut", e.target.value)}
                className="input-base w-full"
              />
            </div>
          </FormField>
        </div>

        {worked && (
          <p className="text-sm text-gold">
            Hours worked: <span className="font-semibold">{worked}</span>
          </p>
        )}
        {!worked && form.clockIn && form.clockOut && !submitAttempted && (
          <p className="text-sm text-danger">Check the times</p>
        )}
      </Section>

      {/* ── No sales switch ─────────────────────────────────── */}
      <Card className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text">No sales today</p>
          <p className="text-xs text-text-muted">Switch on if the booth sold nothing (mall closed, printer down…)</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={form.noSales}
          aria-label="No sales today"
          disabled={disabled}
          onClick={() => setField("noSales", !form.noSales)}
          className={`relative w-12 h-7 shrink-0 rounded-full transition-colors ${form.noSales ? "bg-gold" : "bg-surface-inset border border-border"}`}
        >
          <span
            className={`absolute top-1 h-5 w-5 rounded-full transition-all ${form.noSales ? "left-6 bg-bg" : "left-1 bg-text-muted"}`}
          />
        </button>
      </Card>

      {!form.noSales && (
        <>
          {/* ── Prices ──────────────────────────────────────── */}
          <Section title="Prices">
            <div className="grid grid-cols-2 gap-3">
              <MoneyField
                label="Price per print"
                placeholder="e.g. 500"
                value={form.priceCharged}
                disabled={disabled}
                onChange={setPrice}
                error={show("priceCharged")}
              />
              <MoneyField
                label="Extra print price"
                value={form.extraPrice}
                disabled={disabled}
                onChange={(v) => {
                  setExtraTouched(true);
                  setField("extraPrice", v);
                }}
                error={show("extraPrice")}
              />
            </div>
            <p className="text-xs text-text-muted">
              Filled in from the venue. Change it if you charged something else today.
            </p>
          </Section>

          {/* ── Print Count ─────────────────────────────────── */}
          <Section title="Print Count">
            <NumField
              label="Total prints"
              hint={`${pkr(price)} each`}
              value={form.totalPrints}
              disabled={disabled}
              onChange={(v) => setField("totalPrints", v)}
              error={show("totalPrints")}
            />
            <NumField
              label="Extra prints"
              hint={`${pkr(extra)} each`}
              value={form.extraPrints}
              disabled={disabled}
              onChange={(v) => setField("extraPrints", v)}
              error={show("extraPrints")}
            />

            <Divider label="Printed outside the booth app" />
            <NumField
              label="At the print price"
              value={form.systemPrints500}
              disabled={disabled}
              onChange={(v) => setField("systemPrints500", v)}
              error={show("systemPrints500")}
            />
            <NumField
              label="At the extra price"
              value={form.systemPrints250}
              disabled={disabled}
              onChange={(v) => setField("systemPrints250", v)}
              error={show("systemPrints250")}
            />

            <Divider label="Tracking only — doesn't affect money collected" />
            <NumField
              label="Free prints given"
              value={form.freePrints}
              disabled={disabled}
              onChange={(v) => setField("freePrints", v)}
              error={show("freePrints")}
            />
            <NumField
              label="Wasted prints"
              value={form.wastePrints}
              disabled={disabled}
              onChange={(v) => setField("wastePrints", v)}
              error={show("wastePrints")}
            />
          </Section>

          {/* ── Money Collected ──────────────────────────────── */}
          <Section title="Money Collected">
            <MoneyField
              label="Cash received"
              value={form.cashReceived}
              disabled={disabled}
              onChange={(v) => setField("cashReceived", v)}
              error={show("cashReceived")}
            />
            <MoneyField
              label="Bank transfer received"
              value={form.bankReceived}
              disabled={disabled}
              onChange={(v) => setField("bankReceived", v)}
              error={show("bankReceived")}
            />
          </Section>

          {/* ── Check the money ──────────────────────────────── */}
          <Section title="Check the money">
            <SummaryRow label="Should have collected" value={pkr(d.expected)} />
            <SummaryRow label="Received" value={pkr(d.received)} />
            <div className="pt-3 mt-1 border-t border-border flex items-center justify-between">
              <span className="text-sm text-text-muted">Difference</span>
              <span className={`text-base font-semibold ${d.difference >= 0 ? "text-success" : "text-danger"}`}>
                {d.difference > 0 ? "+" : ""}
                {pkr(d.difference)}
              </span>
            </div>

            {(d.gapNeedsReason || d.reason) && (
              <div className="space-y-3 pt-1" data-invalid={show("varianceReason") ? "true" : undefined}>
                <p className="text-sm font-medium text-text">
                  Why is it different?{strict && d.gapNeedsReason ? "" : " (optional)"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {VARIANCE_REASONS.map((r) => (
                    <Chip
                      key={r.value}
                      active={d.reason === r.value}
                      onClick={() => !disabled && setField("varianceReason", d.reason === r.value ? "" : r.value)}
                    >
                      {r.label}
                    </Chip>
                  ))}
                </div>
                {show("varianceReason") && <p className="text-xs text-danger">{show("varianceReason")}</p>}
                {d.reason && (
                  <FormField
                    label={reasonNeedsNote(d.reason) ? "What happened?" : "Note (optional)"}
                    error={show("varianceNote")}
                  >
                    <input
                      type="text"
                      maxLength={200}
                      placeholder={d.reason === "short" ? "e.g. PKR 1,000 missing, counted twice" : ""}
                      value={form.varianceNote}
                      disabled={disabled}
                      onChange={(e) => setField("varianceNote", e.target.value)}
                      className="input-base w-full"
                    />
                  </FormField>
                )}
              </div>
            )}
          </Section>
        </>
      )}

      {/* ── Operational Expenses ─────────────────────────────── */}
      <Section title="Operational Expenses">
        <p className="text-xs mb-3 text-text-muted">
          Day-of costs — fuel, food, supplies. These come out of the day&apos;s money collected, not personal
          reimbursements.
        </p>

        {form.expenses.map((exp, i) => (
          <div key={i} className="flex gap-2 items-start mb-3">
            <div className="flex-1 space-y-2">
              <select
                value={exp.category}
                disabled={disabled}
                onChange={(e) => setExpenseField(i, "category", e.target.value)}
                aria-label="Type of expense"
                className="input-base w-full"
              >
                {SHIFT_EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="What was it for?"
                value={exp.description}
                disabled={disabled}
                onChange={(e) => setExpenseField(i, "description", e.target.value)}
                className="input-base w-full"
              />
              <div className="flex items-center gap-2">
                <span className="text-sm shrink-0 text-text-muted">PKR</span>
                <input
                  type="number"
                  inputMode="decimal"
                  placeholder="0"
                  min="0"
                  value={exp.amount}
                  disabled={disabled}
                  onChange={(e) => setExpenseField(i, "amount", e.target.value)}
                  className="input-base w-full"
                />
              </div>
              {submitAttempted && expenseErrors[i] && <p className="text-xs text-danger">{expenseErrors[i]}</p>}
            </div>
            {!disabled && form.expenses.length > 1 && (
              <button
                type="button"
                aria-label="Remove expense"
                onClick={() => removeExpense(i)}
                className="mt-1 w-11 h-11 flex items-center justify-center rounded-lg text-xl shrink-0 text-danger bg-danger/10"
              >
                ×
              </button>
            )}
          </div>
        ))}

        {!disabled && (
          <button
            type="button"
            onClick={addExpense}
            className="w-full py-3 rounded-xl text-sm font-medium mt-1 text-gold border border-dashed border-gold/35"
          >
            + Add expense
          </button>
        )}
      </Section>

      {/* ── End of shift ─────────────────────────────────────── */}
      <section>
        <button
          type="button"
          onClick={() => setEndOpen(!endSectionOpen)}
          aria-expanded={endSectionOpen}
          className="w-full flex items-center justify-between min-h-11"
        >
          <SectionLabel>End of shift</SectionLabel>
          <span className="text-xs text-text-muted">{endSectionOpen ? "Hide" : "Show"}</span>
        </button>
        {endSectionOpen && (
          <Card className="space-y-4">
            <NumField
              label="Customers served"
              value={form.customersServed}
              disabled={disabled}
              onChange={(v) => setField("customersServed", v)}
              error={show("customersServed")}
            />
            <div>
              <NumField
                label="Prints left on the roll"
                value={form.paperLeft}
                disabled={disabled}
                onChange={(v) => setField("paperLeft", v)}
                error={show("paperLeft")}
              />
              <p className="text-xs mt-1 text-text-muted">Check the printer screen.</p>
            </div>
            <div className="space-y-2">
              <p className="text-sm text-text">Any problems today?</p>
              <div className="flex flex-wrap gap-2">
                {ISSUE_OPTIONS.map((o) => (
                  <Chip
                    key={o.value}
                    active={form.issues.includes(o.value)}
                    onClick={() => !disabled && toggleIssue(o.value)}
                  >
                    {o.label}
                  </Chip>
                ))}
              </div>
            </div>
            {hadProblem && (
              <NumField
                label="Roughly how long was the booth down?"
                hint="minutes"
                value={form.downtimeMinutes}
                disabled={disabled}
                onChange={(v) => setField("downtimeMinutes", v)}
                error={show("downtimeMinutes")}
              />
            )}
          </Card>
        )}
      </section>

      {/* ── Notes ─────────────────────────────────────────────── */}
      <Section title="Notes">
        <FormField
          label={form.noSales ? "Why were there no sales?" : "Anything the owner should know? (optional)"}
          error={show("notes")}
        >
          <textarea
            rows={3}
            maxLength={300}
            placeholder={form.noSales ? "e.g. Mall closed for maintenance" : "e.g. Printer jammed for an hour"}
            value={form.notes}
            disabled={disabled}
            onChange={(e) => setField("notes", e.target.value)}
            className="input-base w-full"
          />
        </FormField>
      </Section>

      {submitAttempted && errors.form && (
        <Card tone="danger" size="sm" className="text-sm text-danger" data-invalid="true">
          {errors.form}
        </Card>
      )}

      {/* ── Submit ──────────────────────────────────────────── */}
      {!disabled && (
        <Button onClick={handleSubmit} disabled={submitting} className="w-full py-4! rounded-2xl! text-base!">
          {submitting ? submittingLabel : submitLabel}
        </Button>
      )}

      {confirmList && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-bg/75">
          <div className="w-full max-w-sm rounded-2xl p-5 space-y-4 bg-surface border border-[rgba(200,212,224,0.15)]">
            <p className="text-sm font-medium">This looks unusual. Save anyway?</p>
            <ul className="text-xs text-text-muted space-y-1 list-disc pl-4">
              {confirmList.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setConfirmList(null)}>
                Go back
              </Button>
              <Button className="flex-1" disabled={submitting} onClick={() => void send()}>
                Save anyway
              </Button>
            </div>
          </div>
        </div>
      )}

      <InputStyles />
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <SectionLabel>{title}</SectionLabel>
      <Card className="space-y-4">{children}</Card>
    </section>
  );
}

function Divider({ label }: { label: string }) {
  return (
    <div className="pt-1 pb-0.5 border-t border-[rgba(200,212,224,0.08)]">
      <p className="text-xs text-text-muted">{label}</p>
    </div>
  );
}

function NumField({
  label,
  hint,
  value,
  onChange,
  error,
  disabled,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <div data-invalid={error ? "true" : undefined}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <span className="text-sm text-text">{label}</span>
          {hint && <span className="ml-1.5 text-xs text-text-muted">({hint})</span>}
        </div>
        <input
          type="number"
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="0"
          min="0"
          step="1"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="input-base w-24 text-right shrink-0 px-3! py-2.5!"
        />
      </div>
      {error && <p className="text-xs text-right mt-1 text-danger">{error}</p>}
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm text-text-muted">{label}</span>
      <span className="text-sm font-semibold text-text">{value}</span>
    </div>
  );
}
