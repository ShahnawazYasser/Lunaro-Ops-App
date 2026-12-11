import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { pkr } from "@/lib/format";

// Small building blocks shared by the dashboard's cards.

export function Glass({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx("glass rounded-[20px]", className)}>{children}</section>;
}

export function Skel({ className }: { className?: string }) {
  return <div className={cx("rounded-xl bg-surface-inset", className)} />;
}

export function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-3">
      <h2 className="text-base font-semibold leading-[22px]">{children}</h2>
      {aside}
    </div>
  );
}

// "PKR 1,200", or "−PKR 1,200" for a loss.
export function signedPkr(amount: number): string {
  return `${amount < 0 ? "−" : ""}${pkr(Math.abs(amount))}`;
}

export function Chevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-text-muted">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export interface BarRow {
  label: string;
  sub?: string;
  amount: number;
  muted?: boolean;
}

export function BarList({ title, rows, footnote, fill }: { title: string; rows: BarRow[]; footnote?: string; fill: "gold" | "raised" }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <Glass className="p-5 lg:p-6">
      <CardTitle>{title}</CardTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-text-muted">Nothing this month.</p>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => (
            <div key={r.label}>
              <div className="flex items-baseline justify-between gap-3">
                <div className="min-w-0">
                  <p className={cx("truncate text-sm font-medium", r.muted && "text-text-muted")}>{r.label}</p>
                  {r.sub && <p className="truncate text-xs text-text-muted">{r.sub}</p>}
                </div>
                <p className={cx("shrink-0 text-sm font-semibold", r.muted && "text-text-muted")}>{pkr(r.amount)}</p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-inset">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(r.amount / max) * 100}%`,
                    background: fill === "gold" ? "var(--gradient-gold)" : "var(--color-surface-raised)",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {footnote && <p className="mt-4 text-xs text-text-muted">{footnote}</p>}
    </Glass>
  );
}
