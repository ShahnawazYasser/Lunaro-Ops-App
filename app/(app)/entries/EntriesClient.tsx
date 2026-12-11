"use client";

import { useState, useEffect, useCallback } from "react";
import PageHeader from "@/components/PageHeader";
import MonthSwitcher from "@/components/MonthSwitcher";
import ErrorBanner from "@/components/ErrorBanner";
import Spinner from "@/components/Spinner";
import Card from "@/components/Card";
import Badge from "@/components/Badge";
import Button from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import Sheet from "@/components/Sheet";
import Toast, { type ToastState } from "@/components/Toast";
import EmptyState from "@/components/EmptyState";
import { StatLine, DetailSection } from "@/components/RowList";
import Chip from "@/components/Chip";
import ShiftEntryForm, {
  rowToFormValues,
  type ShiftEntryPayload,
  type Venue,
} from "@/components/ShiftEntryForm";
import { formatDate, formatMonthLabel, hoursWorked, shiftMonth, todayInKarachi } from "@/lib/dates";
import { pkr, plural } from "@/lib/format";
import { entryPrices, expectedFromRow, issueLabel, realIssues, reasonLabel } from "@/lib/shift";
import { fetchJson, invalidate, useMonthData } from "@/lib/useMonthData";

// ── Types ──────────────────────────────────────────────────────────────────

export type EntryFilter = "all" | "uncollected" | "short" | "edited" | "no_sales";

interface Props {
  venues: Venue[];
  initial: { entries: EntryRow[] };
  initialMonth: string;
  /** From the link that opened the screen (?filter= and ?user=). */
  initialFilter: EntryFilter;
  initialUser: string | null;
}

const FILTERS: { value: EntryFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "uncollected", label: "Not collected" },
  { value: "short", label: "Short" },
  { value: "edited", label: "Edited" },
  { value: "no_sales", label: "No sales" },
];

interface EntryRow {
  id: string;
  user_id: string;
  entry_date: string;
  venue_id: string;
  event_name: string | null;
  total_prints: number;
  extra_prints: number;
  system_prints_500: number;
  system_prints_250: number;
  free_prints: number;
  waste_prints: number;
  price_charged: number | null;
  extra_price: number | null;
  no_sales: boolean;
  variance_reason: string | null;
  variance_note: string | null;
  customers_served: number | null;
  paper_left: number | null;
  issues: string[];
  downtime_minutes: number | null;
  cash_received: number;
  bank_received: number;
  clock_in: string | null;
  clock_out: string | null;
  notes: string | null;
  cash_collected: boolean;
  cash_collected_at: string | null;
  last_edited_by: string | null;
  last_edited_at: string | null;
  audit_count: number;
  users: { name: string };
  venues: { name: string };
  entry_expenses: { description: string | null; amount: number; category: string }[];
}

// ── Helpers ────────────────────────────────────────────────────────────────

function formatEditedAt(ts: string): string {
  return new Date(ts).toLocaleString("en-PK", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
    timeZone: "Asia/Karachi",
  });
}

// clock_in/clock_out come back from Postgres as "HH:MM:SS"
function venueLabel(row: EntryRow): string {
  return row.venue_id === "event" ? (row.event_name ?? "Event") : row.venues.name;
}

function isEdited(row: EntryRow): boolean {
  return Boolean(row.last_edited_by) || row.audit_count > 1;
}

function matchesFilter(row: EntryRow, filter: EntryFilter): boolean {
  switch (filter) {
    case "uncollected":
      return !row.cash_collected && row.cash_received > 0;
    case "short":
      return row.variance_reason === "short";
    case "edited":
      return isEdited(row);
    case "no_sales":
      return row.no_sales;
    default:
      return true;
  }
}

// ── Change history (Chunk 11b) ─────────────────────────────────────────────

interface AuditItem {
  id: number;
  action: "insert" | "update" | "delete";
  changed: Record<string, { from: unknown; to: unknown }>;
  was_collected: boolean;
  created_at: string;
  actor: { name: string } | null;
}

const FIELD_LABELS: Record<string, string> = {
  venue_id: "Venue",
  event_name: "Event name",
  entry_date: "Date",
  clock_in: "Clock in",
  clock_out: "Clock out",
  total_prints: "Total prints",
  extra_prints: "Extra prints",
  system_prints_500: "Prints outside the app (print price)",
  system_prints_250: "Prints outside the app (extra price)",
  free_prints: "Free prints",
  waste_prints: "Wasted prints",
  price_charged: "Price per print",
  extra_price: "Extra print price",
  no_sales: "No sales today",
  variance_reason: "Why it's different",
  variance_note: "Note on the difference",
  customers_served: "Customers served",
  paper_left: "Prints left on the roll",
  issues: "Problems",
  downtime_minutes: "Booth down (minutes)",
  cash_received: "Cash received",
  bank_received: "Bank received",
  notes: "Notes",
  cash_collected: "Cash collected",
};

function showValue(field: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return v.toLocaleString("en-PK");
  if (Array.isArray(v)) return v.length ? v.map((x) => issueLabel(String(x))).join(", ") : "—";
  if (typeof v === "string") {
    if (field === "variance_reason") return reasonLabel(v) ?? v;
    return field.startsWith("clock_") ? v.slice(0, 5) : v;
  }
  return "—";
}

function ChangeHistory({ entryId }: { entryId: string }) {
  const [items, setItems] = useState<AuditItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/entries/${entryId}/audit`);
        if (cancelled) return;
        if (res.ok) setItems(((await res.json()) as { history: AuditItem[] }).history);
        else setFailed(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [entryId]);

  return (
    <DetailSection title="Changes">
      {failed ? (
        <p className="text-xs text-danger">Couldn&apos;t load the history.</p>
      ) : items === null ? (
        <p className="text-xs text-text-muted">Loading…</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-text-muted">No history recorded.</p>
      ) : (
        <div className="space-y-3">
          {items.map((it) => (
            <div key={it.id} className="text-xs space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-text">{it.actor?.name ?? "Outside the app"}</span>
                <span className="text-text-muted">· {formatEditedAt(it.created_at)}</span>
                {it.was_collected && <Badge tone="danger" shape="tag">Changed after collection</Badge>}
              </div>
              {it.action === "insert" ? (
                <p className="text-text-muted">Entry created</p>
              ) : (
                Object.entries(it.changed).map(([field, c]) => (
                  <p key={field} className="text-text-muted">
                    {FIELD_LABELS[field] ?? field}{" "}
                    <span className="text-text">{showValue(field, c.from)} → {showValue(field, c.to)}</span>
                  </p>
                ))
              )}
            </div>
          ))}
        </div>
      )}
    </DetailSection>
  );
}

// ── Component ──────────────────────────────────────────────────────────────

export default function EntriesClient({ venues, initial, initialMonth, initialFilter, initialUser }: Props) {
  const [month, setMonth] = useState(initialMonth);
  const [filter, setFilter] = useState<EntryFilter>(initialFilter);
  const [userFilter, setUserFilter] = useState<string | null>(initialUser);
  const [collectFor, setCollectFor] = useState<{ userId: string; name: string; count: number; cash: number } | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingCollect, setPendingCollect] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<EntryRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: ToastState["type"], message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const key = `entries:${month}`;
  const fetchEntries = useCallback(
    () => fetchJson<{ entries: EntryRow[] }>(`/api/entries?month=${month}`, "Failed to load entries"),
    [month],
  );
  const { data, loading, error: loadError, refresh, setData } = useMonthData(
    key,
    fetchEntries,
    month === initialMonth ? initial : undefined,
  );
  const allRows = data?.entries ?? [];
  const rows = allRows.filter((r) => matchesFilter(r, filter) && (!userFilter || r.user_id === userFilter));
  const filteredName = userFilter ? allRows.find((r) => r.user_id === userFilter)?.users.name : undefined;
  const error = actionError ?? loadError;

  // Cash still with each attendant, from this month's entries on screen.
  const heldByPerson = [...allRows
    .filter((r) => !r.cash_collected && r.cash_received > 0)
    .reduce((m, r) => {
      const cur = m.get(r.user_id) ?? { userId: r.user_id, name: r.users.name, cash: 0, shifts: 0 };
      cur.cash += r.cash_received;
      cur.shifts += 1;
      return m.set(r.user_id, cur);
    }, new Map<string, { userId: string; name: string; cash: number; shifts: number }>())
    .values()].sort((a, b) => b.cash - a.cash);
  const setRows = (update: (prev: EntryRow[]) => EntryRow[]) =>
    setData((prev) => ({ ...prev, entries: update(prev.entries) }));

  // An entry changed: the dashboard and attendance figures and the staff's own
  // lists are now out of date. (This screen's own month is refreshed directly.)
  const entriesChanged = () => invalidate(["dashboard:", "attendance:", "my-entries:"]);

  const toggleExpanded = (id: string) => {
    setExpandedId((cur) => (cur === id ? null : id));
  };

  const toggleCollected = async (row: EntryRow) => {
    const nextCollected = !row.cash_collected;

    // Optimistic update
    setRows((prev) =>
      prev.map((r) =>
        r.id === row.id
          ? {
              ...r,
              cash_collected: nextCollected,
              cash_collected_at: nextCollected ? new Date().toISOString() : null,
            }
          : r
      )
    );
    setPendingCollect((prev) => new Set(prev).add(row.id));

    try {
      const res = await fetch(`/api/entries/${row.id}/collect`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collected: nextCollected }),
      });

      if (!res.ok) {
        // Revert on failure
        setRows((prev) =>
          prev.map((r) => (r.id === row.id ? row : r))
        );
        setActionError("Couldn't update collected status — try again");
      }
    } catch {
      setRows((prev) => prev.map((r) => (r.id === row.id ? row : r)));
      setActionError("Couldn't update collected status — try again");
    } finally {
      setPendingCollect((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
    }
  };

  const saveEdit = async (row: EntryRow, payload: ShiftEntryPayload) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/entries/${row.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };

      if (res.ok) {
        setEditing(null);
        showToast("success", "Entry updated");
        entriesChanged();
        await refresh();
      } else {
        showToast("error", data.error ?? "Couldn't save the changes");
      }
    } catch {
      showToast("error", "Could not save — check your connection");
    } finally {
      setSaving(false);
    }
  };

  // "Collect all": first ask the server what would be collected (every month,
  // up to today), then confirm with that exact count and amount.
  const askCollectAll = async (userId: string, name: string) => {
    try {
      const res = await fetch(`/api/entries/collect?userId=${userId}&upTo=${todayInKarachi()}`);
      const body = (await res.json()) as { count?: number; cash?: number; error?: string };
      if (!res.ok || body.count === undefined || body.cash === undefined) {
        showToast("error", body.error ?? "Couldn't check what is still to collect");
        return;
      }
      if (body.count === 0) {
        showToast("success", `Nothing left to collect from ${name}`);
        await refresh();
        return;
      }
      setCollectFor({ userId, name, count: body.count, cash: body.cash });
    } catch {
      showToast("error", "Could not check — check your connection");
    }
  };

  const collectAll = async () => {
    if (!collectFor) return;
    setCollecting(true);
    try {
      const res = await fetch("/api/entries/collect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: collectFor.userId, upTo: todayInKarachi() }),
      });
      const body = (await res.json()) as { count?: number; cash?: number; error?: string };
      if (res.ok) {
        showToast("success", `Collected ${pkr(body.cash ?? 0)} from ${collectFor.name}`);
        setCollectFor(null);
        invalidate(["dashboard:", "my-entries:", "entries:"]);
        await refresh();
      } else {
        showToast("error", body.error ?? "Couldn't mark the cash as collected");
      }
    } catch {
      showToast("error", "Could not save — check your connection");
    } finally {
      setCollecting(false);
    }
  };

  const deleteEntry = async (row: EntryRow) => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/entries/${row.id}`, { method: "DELETE" });
      if (res.ok) {
        setConfirmDelete(false);
        setEditing(null);
        showToast("success", "Entry deleted");
        entriesChanged();
        await refresh();
      } else {
        const data = (await res.json()) as { error?: string };
        showToast("error", data.error ?? "Couldn't delete this entry");
        setConfirmDelete(false);
      }
    } catch {
      showToast("error", "Could not delete — check your connection");
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="bg-bg text-text">
      <Toast toast={toast} />

      {editing && (
        <Sheet title="Edit entry" subtitle={`${editing.users.name} · ${formatDate(editing.entry_date, { year: false })}`} onClose={() => setEditing(null)}>
          <ShiftEntryForm
            venues={venues}
            initialValues={rowToFormValues(editing)}
            submitLabel="Save changes"
            submitting={saving}
            mode="owner"
            dateReadOnly
            onSubmit={(payload) => saveEdit(editing, payload)}
            onError={(msg) => showToast("error", msg)}
          />
          <Button
            variant="danger"
            size="lg"
            className="w-full mt-4"
            disabled={saving || deleting}
            onClick={() => setConfirmDelete(true)}
          >
            Delete entry
          </Button>
        </Sheet>
      )}

      {editing && confirmDelete && (
        <ConfirmDialog
          title="Delete this entry?"
          message="Its expenses are deleted too. The change history is kept."
          busy={deleting}
          onConfirm={() => { void deleteEntry(editing); }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}

      <PageHeader title="Entries">
        <MonthSwitcher label={formatMonthLabel(month)} onPrev={() => setMonth((m) => shiftMonth(m, -1))} onNext={() => setMonth((m) => shiftMonth(m, 1))} />
      </PageHeader>

      {collectFor && (
        <ConfirmDialog
          title={`Collect all from ${collectFor.name}?`}
          message={`This marks ${plural(collectFor.count, "shift", "shifts")} up to today as collected: ${pkr(collectFor.cash)} in cash.`}
          confirmLabel="Collect"
          tone="primary"
          busy={collecting}
          onConfirm={() => { void collectAll(); }}
          onCancel={() => setCollectFor(null)}
        />
      )}

      {error && <ErrorBanner message={error} onRetry={() => { setActionError(null); void refresh(); }} />}

      <main className="max-w-lg mx-auto px-4 py-5 space-y-2">
        <div className="flex flex-wrap gap-2 pb-1">
          {FILTERS.map((f) => (
            <Chip key={f.value} active={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </Chip>
          ))}
          {userFilter && (
            <Chip active onClick={() => setUserFilter(null)}>
              {filteredName ?? "One person"} ×
            </Chip>
          )}
        </div>

        {!loading && filter === "uncollected" && heldByPerson.length > 0 && (
          <Card className="space-y-2">
            <p className="text-xs text-text-muted">Cash not collected this month</p>
            {heldByPerson
              .filter((p) => !userFilter || p.userId === userFilter)
              .map((p) => (
                <div key={p.userId} className="flex items-center justify-between gap-3 min-h-11">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-text-muted">
                      {pkr(p.cash)} · {plural(p.shifts, "shift", "shifts")}
                    </p>
                  </div>
                  <Button variant="tint" size="sm" onClick={() => { void askCollectAll(p.userId, p.name); }}>
                    Collect all
                  </Button>
                </div>
              ))}
          </Card>
        )}

        {loading ? (
          <Spinner />
        ) : rows.length === 0 ? (
          <EmptyState
            message={allRows.length === 0 ? "No shift entries for this month" : "No entries match this filter"}
            tall
          />
        ) : (
          rows.map((row) => {
            const amountReceived = row.cash_received + row.bank_received;
            const expensesTotal = row.entry_expenses.reduce((s, e) => s + e.amount, 0);
            const net = amountReceived - expensesTotal;
            const expanded = expandedId === row.id;
            const isPending = pendingCollect.has(row.id);

            const expected = expectedFromRow(row);
            const difference = amountReceived - expected;
            const { price, extra } = entryPrices(row.price_charged, row.extra_price);
            const reason = reasonLabel(row.variance_reason);
            const problems = realIssues(row.issues);

            return (
              <Card
                key={row.id}
                size="sm"
                className={`p-0! overflow-hidden ${row.cash_collected ? "border-gold/40!" : ""}`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleExpanded(row.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleExpanded(row.id);
                    }
                  }}
                  className="w-full text-left p-3.5 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {/* Collect checkbox — separate hit area, stops propagation */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isPending) void toggleCollected(row);
                        }}
                        disabled={isPending}
                        aria-label={row.cash_collected ? "Mark as not collected" : "Mark as collected"}
                        className="mt-0.5 shrink-0 w-9 h-9 -m-1.5 flex items-center justify-center rounded-lg disabled:opacity-50"
                      >
                        <span
                          className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                            row.cash_collected ? "bg-gold border-gold" : "bg-transparent border-[rgba(200,212,224,0.3)]"
                          }`}
                        >
                          {row.cash_collected && <span className="text-bg text-[13px] leading-none">✓</span>}
                        </span>
                      </button>

                      <div className="min-w-0">
                        <p className="text-sm font-medium">{row.users.name}</p>
                        <p className="text-xs text-text-muted">
                          {venueLabel(row)} · {formatDate(row.entry_date, { year: false })}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {row.cash_collected && <Badge shape="tag">Collected</Badge>}
                          {isEdited(row) && <Badge shape="tag" tone="outline">Edited</Badge>}
                          {row.no_sales && <Badge shape="tag" tone="muted">No sales</Badge>}
                          {reason && (
                            <Badge shape="tag" tone={row.variance_reason === "short" ? "danger" : "muted"}>{reason}</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className={`text-sm font-semibold shrink-0 ${net >= 0 ? "text-success" : "text-danger"}`}>
                      {pkr(net)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-border/70">
                    <StatLine label="Hours worked" value={hoursWorked(row.clock_in, row.clock_out) || "—"} />
                    <StatLine label="Amount received" value={pkr(amountReceived)} />
                    <StatLine label="Total prints" value={`${row.total_prints}`} />
                    <StatLine label="Free prints" value={`${row.free_prints}`} />
                  </div>
                </div>

                {expanded && (
                  <div className="px-3.5 pb-3.5 pt-3 space-y-4 border-t border-border/70">
                    <DetailSection title="Shift">
                      <StatLine label="Clock in" value={row.clock_in?.slice(0, 5) ?? "—"} />
                      <StatLine label="Clock out" value={row.clock_out?.slice(0, 5) ?? "—"} />
                      <StatLine label="Hours worked" value={hoursWorked(row.clock_in, row.clock_out) || "—"} />
                    </DetailSection>

                    <DetailSection title="Prints">
                      <StatLine label={`Total (× ${pkr(price)})`} value={`${row.total_prints} · ${pkr(row.total_prints * price)}`} />
                      <StatLine label={`Extra (× ${pkr(extra)})`} value={`${row.extra_prints} · ${pkr(row.extra_prints * extra)}`} />
                      <StatLine label="Outside the app, print price" value={`${row.system_prints_500} · ${pkr(row.system_prints_500 * price)}`} />
                      <StatLine label="Outside the app, extra price" value={`${row.system_prints_250} · ${pkr(row.system_prints_250 * extra)}`} />
                      <StatLine label="Free prints" value={`${row.free_prints}`} />
                      <StatLine label="Waste prints" value={`${row.waste_prints}`} />
                      <div className="pt-1.5 flex items-center justify-between border-t border-border/70">
                        <span className="text-xs text-text-muted">Should have collected</span>
                        <span className="text-xs font-semibold text-gold">{pkr(expected)}</span>
                      </div>
                    </DetailSection>

                    <DetailSection title="Money">
                      {row.no_sales && <StatLine label="No sales today" value="Yes" />}
                      {row.price_charged === null && (
                        <StatLine label="Price per print" value={`Not entered (checked at ${pkr(price)})`} />
                      )}
                      <StatLine label="Cash received" value={pkr(row.cash_received)} />
                      <StatLine label="Bank received" value={pkr(row.bank_received)} />
                      <StatLine label="Total received" value={pkr(amountReceived)} />
                      <div className="pt-1.5 flex items-center justify-between border-t border-border/70">
                        <span className="text-xs text-text-muted">Difference vs expected</span>
                        <span className={`text-xs font-semibold ${difference >= 0 ? "text-success" : "text-danger"}`}>
                          {difference >= 0 ? "+" : ""}{pkr(difference)}
                        </span>
                      </div>
                      {reason && (
                        <StatLine label="Why it's different" value={[reason, row.variance_note].filter(Boolean).join(" · ")} />
                      )}
                    </DetailSection>

                    {(row.customers_served !== null || row.paper_left !== null || row.issues.length > 0) && (
                      <DetailSection title="End of shift">
                        {row.customers_served !== null && <StatLine label="Customers served" value={`${row.customers_served}`} />}
                        {row.paper_left !== null && <StatLine label="Prints left on the roll" value={`${row.paper_left}`} />}
                        {row.issues.length > 0 && (
                          <StatLine label="Problems" value={problems.length ? problems.map(issueLabel).join(", ") : "None"} />
                        )}
                        {row.downtime_minutes !== null && <StatLine label="Booth down" value={`${row.downtime_minutes} min`} />}
                      </DetailSection>
                    )}

                    {row.entry_expenses.length > 0 && (
                      <DetailSection title="Expenses">
                        {row.entry_expenses.map((exp, i) => (
                          <StatLine key={i} label={`${exp.description ?? "Expense"} · ${exp.category}`} value={pkr(exp.amount)} />
                        ))}
                        <div className="pt-1.5 flex items-center justify-between border-t border-border/70">
                          <span className="text-xs text-text-muted">Net (received − expenses)</span>
                          <span className={`text-xs font-semibold ${net >= 0 ? "text-success" : "text-danger"}`}>{pkr(net)}</span>
                        </div>
                      </DetailSection>
                    )}

                    {row.notes && (
                      <DetailSection title="Notes">
                        <p className="text-xs text-text">{row.notes}</p>
                      </DetailSection>
                    )}

                    {row.last_edited_at && (
                      <p className="text-xs text-text-muted">
                        Edited by the owner on {formatEditedAt(row.last_edited_at)}
                      </p>
                    )}

                    <ChangeHistory entryId={row.id} />

                    <Button size="lg" className="w-full" onClick={() => setEditing(row)}>
                      Edit
                    </Button>
                  </div>
                )}
              </Card>
            );
          })
        )}
      </main>

    </div>
  );
}
