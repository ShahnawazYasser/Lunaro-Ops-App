"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import Card from "@/components/Card";
import PageHeader from "@/components/PageHeader";
import Toast, { type ToastState } from "@/components/Toast";
import ShiftEntryForm, {
  blankShiftEntryValues,
  type ShiftEntryPayload,
  type Venue,
} from "@/components/ShiftEntryForm";
import { clearEntryDraft, entryDraftKey } from "@/lib/entry-draft";
import { STAFF_BACKDATE_DAYS } from "@/lib/entry-input";
import { addDays, todayInKarachi } from "@/lib/dates";
import { pkr, plural } from "@/lib/format";
import { invalidate } from "@/lib/useMonthData";

interface Props {
  user: { id: string; name: string; role: string };
  venues: Venue[];
  /** Cash this person has taken on shifts and not yet handed over. */
  holding: { amount: number; shifts: number };
}

export default function EntryClient({ user, venues, holding }: Props) {
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  // Bumped after a successful save — remounts the form back to a blank state.
  const [formKey, setFormKey] = useState(0);
  const [held, setHeld] = useState(holding);
  const draftKey = entryDraftKey(user.id);
  const today = todayInKarachi();
  // Staff log today or yesterday; the owner may log any past day.
  const minDate = user.role === "owner" ? undefined : addDays(today, -STAFF_BACKDATE_DAYS);

  const showToast = useCallback((type: ToastState["type"], message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const handleSubmit = async (payload: ShiftEntryPayload) => {
    setLockedMessage(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json()) as { error?: string; updated?: boolean };

      if (res.ok) {
        showToast("success", data.updated ? "Shift updated!" : "Shift saved!");
        clearEntryDraft(draftKey);
        if (payload.cashReceived > 0) {
          setHeld((h) => ({ amount: h.amount + payload.cashReceived, shifts: h.shifts + 1 }));
        }
        setFormKey((k) => k + 1);
        invalidate(["dashboard:", "attendance:", "entries:", "my-entries:"]);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (res.status === 409) {
        setLockedMessage(
          data.error ?? "This entry has been finalized by the owner. Contact them to make changes."
        );
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        showToast("error", data.error ?? "Something went wrong");
      }
    } catch {
      showToast("error", "Could not submit — check your connection");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-bg text-text">
      <PageHeader
        title="Lunaro Ops"
        right={<span className="text-sm text-text-muted">{user.name}</span>}
      />
      <Toast toast={toast} />

      {/* ── Locked entry banner ──────────────────────────────────── */}
      {lockedMessage && (
        <div className="max-w-lg mx-auto px-4 pt-4">
          <Card tone="danger" size="sm" className="text-sm text-danger">
            {lockedMessage}
          </Card>
        </div>
      )}

      {/* ── Page title ─────────────────────────────────────────── */}
      <div className="px-4 pt-5 pb-2 max-w-lg mx-auto">
        <h1 className="text-xl font-semibold text-text">Daily Entry</h1>
        <p className="text-sm mt-0.5 text-text-muted">Fill in your shift details below</p>
        {held.amount > 0 && (
          <Link
            href="/my-entries"
            className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-gold/15 px-3 py-2.5 text-sm text-gold min-h-11"
          >
            <span>
              You are holding <span className="font-semibold">{pkr(held.amount)}</span> from{" "}
              {plural(held.shifts, "shift", "shifts")}
            </span>
            <span aria-hidden="true">›</span>
          </Link>
        )}
      </div>

      <main className="max-w-lg mx-auto px-4 pb-28 lg:pb-10">
        <ShiftEntryForm
          key={formKey}
          venues={venues}
          initialValues={blankShiftEntryValues()}
          submitLabel="Submit Shift"
          submitting={submitting}
          mode="staff"
          minDate={minDate}
          maxDate={today}
          draftKey={draftKey}
          onSubmit={handleSubmit}
          onError={(msg) => showToast("error", msg)}
          onDateChange={() => setLockedMessage(null)}
        />
      </main>

    </div>
  );
}
