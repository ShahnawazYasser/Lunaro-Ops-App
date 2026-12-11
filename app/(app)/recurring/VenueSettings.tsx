"use client";

import { useState } from "react";
import Button from "@/components/Button";
import Card from "@/components/Card";
import SectionLabel from "@/components/SectionLabel";

export interface VenueSetting {
  id: string;
  name: string;
  defaultPrice: number | null;
  paperReorderAt: number | null;
}

interface Props {
  venues: VenueSetting[];
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}

// Per-venue settings (Chunk 15b): the usual price per print, which pre-fills
// the staff entry form, and when to warn that the printer paper is running low.
export default function VenueSettings({ venues, onSaved, onError }: Props) {
  return (
    <section>
      <SectionLabel>Venue Settings</SectionLabel>
      <p className="text-xs mb-2 text-text-muted">
        The price fills in the staff entry form (they can still change it). The paper warning shows on the
        Dashboard when prints left on the roll fall to that number.
      </p>
      <div className="space-y-2">
        {venues.map((v) => (
          <VenueRow key={v.id} venue={v} onSaved={onSaved} onError={onError} />
        ))}
      </div>
    </section>
  );
}

function VenueRow({ venue, onSaved, onError }: { venue: VenueSetting } & Omit<Props, "venues">) {
  const [price, setPrice] = useState(venue.defaultPrice === null ? "" : String(venue.defaultPrice));
  const [paper, setPaper] = useState(venue.paperReorderAt === null ? "" : String(venue.paperReorderAt));
  const [saved, setSaved] = useState({ price, paper });
  const [busy, setBusy] = useState(false);
  const dirty = price !== saved.price || paper !== saved.paper;

  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/venues/${venue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultPrice: price.trim() === "" ? null : Number(price),
          paperReorderAt: paper.trim() === "" ? null : Number(paper),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (res.ok) {
        setSaved({ price, paper });
        onSaved(`${venue.name} saved`);
      } else {
        onError(body.error ?? "Couldn't save the venue");
      }
    } catch {
      onError("Could not save — check your connection");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card size="sm" className="space-y-3">
      <p className="text-sm font-medium text-text">{venue.name}</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0">
          <span className="block text-xs mb-1 text-text-muted">Price per print (PKR)</span>
          <input
            type="number"
            inputMode="decimal"
            min="1"
            placeholder="Not set"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="input-base w-full"
          />
        </label>
        <label className="block min-w-0">
          <span className="block text-xs mb-1 text-text-muted">Warn at prints left</span>
          <input
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            min="0"
            placeholder="Not set"
            value={paper}
            onChange={(e) => setPaper(e.target.value)}
            className="input-base w-full"
          />
        </label>
      </div>
      {dirty && (
        <Button size="sm" disabled={busy} onClick={() => { void save(); }}>
          {busy ? "Saving…" : "Save"}
        </Button>
      )}
    </Card>
  );
}
