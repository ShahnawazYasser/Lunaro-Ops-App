// Shift-entry rules shared by the form, the API and the owner screens.
// Pure and client-safe: no server imports.

// Old rows (before Chunk 15) have no price. They keep the original PKR 500 /
// PKR 250 so their "should have collected" figure never moves.
export const DEFAULT_PRINT_PRICE = 500;

// A gap bigger than this between received and expected needs a reason.
export const VARIANCE_THRESHOLD = 500;

export interface ExpectedInput {
  totalPrints: number;
  extraPrints: number;
  systemPrints500: number;
  systemPrints250: number;
  priceCharged: number | null;
  extraPrice: number | null;
}

/** The price per print and per extra print an entry is checked against. */
export function entryPrices(priceCharged: number | null, extraPrice: number | null): { price: number; extra: number } {
  const price = priceCharged ?? DEFAULT_PRINT_PRICE;
  return { price, extra: extraPrice ?? price / 2 };
}

/**
 * "Should have collected" for a shift. Only ever a comparison with what was
 * received — never revenue (revenue is cash_received + bank_received).
 */
export function expectedAmount(i: ExpectedInput): number {
  const { price, extra } = entryPrices(i.priceCharged, i.extraPrice);
  return (i.totalPrints + i.systemPrints500) * price + (i.extraPrints + i.systemPrints250) * extra;
}

/** Same as expectedAmount, from a snake_case shift_entries row. */
export function expectedFromRow(r: {
  total_prints: number;
  extra_prints: number;
  system_prints_500: number;
  system_prints_250: number;
  price_charged: number | null;
  extra_price?: number | null;
}): number {
  return expectedAmount({
    totalPrints: r.total_prints,
    extraPrints: r.extra_prints,
    systemPrints500: r.system_prints_500,
    systemPrints250: r.system_prints_250,
    priceCharged: r.price_charged,
    extraPrice: r.extra_price ?? null,
  });
}

/** True when received and expected are far enough apart to need a reason. */
export function needsReason(received: number, expected: number): boolean {
  return Math.abs(received - expected) > VARIANCE_THRESHOLD;
}

// ── Why is it different? ────────────────────────────────────────────────────

export const VARIANCE_REASONS = [
  { value: "discount", label: "Discount given", short: "Discount" },
  { value: "free_given", label: "Free prints given", short: "Free prints" },
  { value: "short", label: "Short (cash missing)", short: "Short" },
  { value: "tip_or_extra", label: "Tip or extra", short: "Tip or extra" },
  { value: "event_prepaid", label: "Event already paid for", short: "Event paid" },
  { value: "other", label: "Other", short: "Other" },
] as const;

export type VarianceReason = (typeof VARIANCE_REASONS)[number]["value"];

export function isVarianceReason(v: unknown): v is VarianceReason {
  return typeof v === "string" && VARIANCE_REASONS.some((r) => r.value === v);
}

/** "Short" and "Other" must say what happened. */
export function reasonNeedsNote(r: VarianceReason | null): boolean {
  return r === "short" || r === "other";
}

export function reasonLabel(r: string | null | undefined): string | null {
  return VARIANCE_REASONS.find((x) => x.value === r)?.short ?? null;
}

// ── Any problems today? ─────────────────────────────────────────────────────

export const ISSUE_OPTIONS = [
  { value: "printer_jam", label: "Printer jam" },
  { value: "camera", label: "Camera" },
  { value: "power_cut", label: "Power cut" },
  { value: "internet", label: "Internet" },
  { value: "card_machine", label: "Card machine" },
  { value: "venue_issue", label: "Venue issue" },
  { value: "none", label: "None" },
] as const;

export type IssueValue = (typeof ISSUE_OPTIONS)[number]["value"];

export function isIssue(v: unknown): v is IssueValue {
  return typeof v === "string" && ISSUE_OPTIONS.some((o) => o.value === v);
}

export function issueLabel(v: string): string {
  return ISSUE_OPTIONS.find((o) => o.value === v)?.label ?? v;
}

/** Real problems only ("None" is an answer, not a problem). */
export function realIssues(issues: readonly string[] | null | undefined): string[] {
  return (issues ?? []).filter((i) => i !== "none");
}

// ── Sanity checks (warnings, never blocks) ──────────────────────────────────

export const UNUSUAL = {
  prints: 400,
  received: 300_000,
  shiftMinutes: 14 * 60,
};
