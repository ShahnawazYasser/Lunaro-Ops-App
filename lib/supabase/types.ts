// Typed database schema for Supabase.
// Keep in sync with supabase_schema.sql.
// Structure matches what Supabase CLI would generate — required for type inference.

export type UserRole = "employee" | "owner";

// Money-out model (Phase D): one `expenses` table.
//   paid_by = 'company'  → a normal business expense, no reimbursement status
//   paid_by = 'employee' → the employee fronted the money and is owed it back
//                          until reimbursement_status = 'paid'
// Either way the row always counts as an expense in P&L.
export type PaidBy = "company" | "employee";
export type ReimbursementStatus = "pending" | "paid";

// The legacy `reimbursements_legacy` and `entry_expenses_legacy` tables still
// exist in the database as read-only historical copies pending a cleanup
// phase. They are deliberately NOT typed here — nothing in the app may query
// them.

// Bookings (Phase F) — paid client events. Cash-basis revenue: see
// migration_bookings.sql / supabase_schema.sql / CLAUDE.md for the full rule.
export type BookingStatus = "upcoming" | "completed" | "cancelled";

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          name: string;
          role: UserRole;
          pin_hash: string;
          created_at: string;
          active: boolean;
          must_set_pin: boolean;
          pin_changed_at: string | null;
          session_version: number;
        };
        Insert: {
          id?: string;
          name: string;
          role: UserRole;
          pin_hash: string;
          created_at?: string;
          active?: boolean;
          must_set_pin?: boolean;
          pin_changed_at?: string | null;
          session_version?: number;
        };
        Update: {
          id?: string;
          name?: string;
          role?: UserRole;
          pin_hash?: string;
          created_at?: string;
          active?: boolean;
          must_set_pin?: boolean;
          pin_changed_at?: string | null;
          session_version?: number;
        };
        Relationships: [];
      };
      venues: {
        Row: {
          id: string;
          name: string;
          location: string | null;
          active: boolean;
          collects_payments: boolean;
          default_price: number | null;
          paper_reorder_at: number | null;
        };
        Insert: {
          id: string;
          name: string;
          location?: string | null;
          active?: boolean;
          collects_payments?: boolean;
          default_price?: number | null;
          paper_reorder_at?: number | null;
        };
        Update: {
          id?: string;
          name?: string;
          location?: string | null;
          active?: boolean;
          collects_payments?: boolean;
          default_price?: number | null;
          paper_reorder_at?: number | null;
        };
        Relationships: [];
      };
      shift_entries: {
        Row: {
          id: string;
          user_id: string;
          entry_date: string;
          venue_id: string;
          total_prints: number;
          extra_prints: number;
          system_prints_500: number;
          system_prints_250: number;
          free_prints: number;
          waste_prints: number;
          // Informational only (Chunk 3) — never used to compute revenue.
          price_charged: number | null;
          cash_received: number;
          bank_received: number;
          clock_in: string | null;
          clock_out: string | null;
          event_name: string | null;
          notes: string | null;
          cash_collected: boolean;
          cash_collected_at: string | null;
          last_edited_by: string | null;
          last_edited_at: string | null;
          created_at: string;
          updated_at: string;
          // Chunk 15a — price of an extra print (null = half of price_charged)
          extra_price: number | null;
          no_sales: boolean;
          variance_reason: "discount" | "free_given" | "short" | "tip_or_extra" | "event_prepaid" | "other" | null;
          variance_note: string | null;
          // Chunk 15b — optional end-of-shift report
          customers_served: number | null;
          paper_left: number | null;
          issues: string[];
          downtime_minutes: number | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          entry_date: string;
          venue_id: string;
          total_prints?: number;
          extra_prints?: number;
          system_prints_500?: number;
          system_prints_250?: number;
          free_prints?: number;
          waste_prints?: number;
          price_charged?: number | null;
          cash_received?: number;
          bank_received?: number;
          clock_in?: string | null;
          clock_out?: string | null;
          event_name?: string | null;
          notes?: string | null;
          cash_collected?: boolean;
          cash_collected_at?: string | null;
          last_edited_by?: string | null;
          last_edited_at?: string | null;
          created_at?: string;
          updated_at?: string;
          extra_price?: number | null;
          no_sales?: boolean;
          variance_reason?: "discount" | "free_given" | "short" | "tip_or_extra" | "event_prepaid" | "other" | null;
          variance_note?: string | null;
          customers_served?: number | null;
          paper_left?: number | null;
          issues?: string[];
          downtime_minutes?: number | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          entry_date?: string;
          venue_id?: string;
          total_prints?: number;
          extra_prints?: number;
          system_prints_500?: number;
          system_prints_250?: number;
          free_prints?: number;
          waste_prints?: number;
          price_charged?: number | null;
          cash_received?: number;
          bank_received?: number;
          clock_in?: string | null;
          clock_out?: string | null;
          event_name?: string | null;
          notes?: string | null;
          cash_collected?: boolean;
          cash_collected_at?: string | null;
          last_edited_by?: string | null;
          last_edited_at?: string | null;
          updated_at?: string;
          extra_price?: number | null;
          no_sales?: boolean;
          variance_reason?: "discount" | "free_given" | "short" | "tip_or_extra" | "event_prepaid" | "other" | null;
          variance_note?: string | null;
          customers_served?: number | null;
          paper_left?: number | null;
          issues?: string[];
          downtime_minutes?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "shift_entries_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_entries_last_edited_by_fkey";
            columns: ["last_edited_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shift_entries_venue_id_fkey";
            columns: ["venue_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id"];
          },
        ];
      };
      expenses: {
        Row: {
          id: string;
          expense_date: string;
          category: string;
          amount: number;
          description: string | null;
          receipt_url: string | null;
          paid_by: PaidBy;
          payer_user_id: string | null;
          reimbursement_status: ReimbursementStatus | null;
          related_user_id: string | null;
          shift_entry_id: string | null;
          venue_id: string | null;
          is_owner_draw: boolean;
          recurring_id: string | null;
          recurring_month: string | null;
          logged_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          expense_date: string;
          category: string;
          amount: number;
          description?: string | null;
          receipt_url?: string | null;
          paid_by: PaidBy;
          payer_user_id?: string | null;
          reimbursement_status?: ReimbursementStatus | null;
          related_user_id?: string | null;
          shift_entry_id?: string | null;
          venue_id?: string | null;
          is_owner_draw?: boolean;
          recurring_id?: string | null;
          recurring_month?: string | null;
          logged_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          expense_date?: string;
          category?: string;
          amount?: number;
          description?: string | null;
          receipt_url?: string | null;
          paid_by?: PaidBy;
          payer_user_id?: string | null;
          reimbursement_status?: ReimbursementStatus | null;
          related_user_id?: string | null;
          shift_entry_id?: string | null;
          venue_id?: string | null;
          is_owner_draw?: boolean;
          recurring_id?: string | null;
          recurring_month?: string | null;
          logged_by?: string;
          updated_at?: string;
        };
        // NOTE: three separate FKs to `users`. Any PostgREST embed of users
        // from this table MUST pin the constraint name (e.g.
        // `users!expenses_payer_user_id_fkey(name)`) or it fails with
        // PGRST201 "more than one relationship was found".
        Relationships: [
          {
            foreignKeyName: "expenses_payer_user_id_fkey";
            columns: ["payer_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_related_user_id_fkey";
            columns: ["related_user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_logged_by_fkey";
            columns: ["logged_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_shift_entry_id_fkey";
            columns: ["shift_entry_id"];
            isOneToOne: false;
            referencedRelation: "shift_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "expenses_venue_id_fkey";
            columns: ["venue_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id"];
          },
        ];
      };
      bookings: {
        Row: {
          id: string;
          client_name: string;
          event_name: string | null;
          package: string | null;
          amount_charged: number;
          event_date: string;
          notes: string | null;
          advance_amount: number | null;
          advance_date: string | null;
          final_amount: number | null;
          final_date: string | null;
          status: BookingStatus;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_name: string;
          event_name?: string | null;
          package?: string | null;
          amount_charged: number;
          event_date: string;
          notes?: string | null;
          advance_amount?: number | null;
          advance_date?: string | null;
          final_amount?: number | null;
          final_date?: string | null;
          status?: BookingStatus;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          client_name?: string;
          event_name?: string | null;
          package?: string | null;
          amount_charged?: number;
          event_date?: string;
          notes?: string | null;
          advance_amount?: number | null;
          advance_date?: string | null;
          final_amount?: number | null;
          final_date?: string | null;
          status?: BookingStatus;
          created_by?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookings_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      assets: {
        Row: {
          id: string;
          name: string;
          cost: number;
          purchase_date: string;
          useful_life_months: number;
          salvage_value: number;
          venue_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          cost: number;
          purchase_date: string;
          useful_life_months: number;
          salvage_value?: number;
          venue_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          cost?: number;
          purchase_date?: string;
          useful_life_months?: number;
          salvage_value?: number;
          venue_id?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assets_venue_id_fkey";
            columns: ["venue_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id"];
          },
        ];
      };
      // payout_due (Chunk 4) is a plain manual date, not a generated column —
      // Lanes' actual payout date varies from the ~10-day estimate, so it's
      // entered by hand once known (see migration_payout_due_manual.sql).
      payout_cycles: {
        Row: {
          id: string;
          venue_id: string;
          cycle_start: string;
          cycle_end: string;
          payout_due: string | null;
          gross_amount: number | null;
          rent_deducted: number;
          received_on: string | null;
          received_amount: number | null;
        };
        Insert: {
          id?: string;
          venue_id: string;
          cycle_start: string;
          cycle_end: string;
          payout_due?: string | null;
          gross_amount?: number | null;
          rent_deducted?: number;
          received_on?: string | null;
          received_amount?: number | null;
        };
        Update: {
          id?: string;
          venue_id?: string;
          cycle_start?: string;
          cycle_end?: string;
          payout_due?: string | null;
          gross_amount?: number | null;
          rent_deducted?: number;
          received_on?: string | null;
          received_amount?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "payout_cycles_venue_id_fkey";
            columns: ["venue_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id"];
          },
        ];
      };
      // due_day is retained by the schema but no longer drives the dashboard's
      // rent-coverage check (Chunk 4 follow-up) — rent is deducted from
      // whichever payout cycle it lands in (payout_cycles.rent_deducted), not
      // on a fixed day of the month.
      recurring_expenses: {
        Row: {
          id: string;
          name: string;
          category: string;
          amount: number;
          due_day: number;
          venue_id: string | null;
          active: boolean;
          starts_on: string | null;
          ends_on: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          category: string;
          amount: number;
          due_day: number;
          venue_id?: string | null;
          active?: boolean;
          starts_on?: string | null;
          ends_on?: string | null;
        };
        Update: {
          id?: string;
          name?: string;
          category?: string;
          amount?: number;
          due_day?: number;
          venue_id?: string | null;
          active?: boolean;
          starts_on?: string | null;
          ends_on?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "recurring_expenses_venue_id_fkey";
            columns: ["venue_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id"];
          },
        ];
      };
      attendance_overrides: {
        Row: {
          id: string;
          user_id: string;
          override_date: string;
          is_present: boolean;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          override_date: string;
          is_present: boolean;
          created_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          override_date?: string;
          is_present?: boolean;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attendance_overrides_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attendance_overrides_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      login_attempts: {
        Row: {
          name: string;
          attempted_at: string;
          ip: string | null;
        };
        Insert: {
          name: string;
          attempted_at?: string;
          ip?: string | null;
        };
        Update: {
          name?: string;
          attempted_at?: string;
        };
        Relationships: [];
      };
      entry_audit: {
        Row: {
          id: number;
          entry_id: string;
          entry_date: string;
          actor_id: string | null;
          action: "insert" | "update" | "delete";
          changed: Record<string, { from: unknown; to: unknown }>;
          was_collected: boolean;
          created_at: string;
        };
        Insert: {
          id?: number;
          entry_id: string;
          entry_date: string;
          actor_id?: string | null;
          action: "insert" | "update" | "delete";
          changed: Record<string, { from: unknown; to: unknown }>;
          was_collected?: boolean;
          created_at?: string;
        };
        Update: {
          id?: number;
          entry_id?: string;
          entry_date?: string;
          actor_id?: string | null;
          action?: "insert" | "update" | "delete";
          changed?: Record<string, { from: unknown; to: unknown }>;
          was_collected?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "entry_audit_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      asset_depreciation: {
        Row: {
          asset_id: string;
          name: string;
          month: string;
          amount: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      replace_entry_expenses: {
        Args: {
          p_shift_entry_id: string;
          p_expenses: { description: string; amount: number; category?: string | null }[];
        };
        Returns: void;
      };
      save_shift_entry: {
        Args: {
          p_entry: Record<string, unknown>;
          p_expenses: { description: string; amount: number; category?: string | null }[];
          p_entry_id?: string | null;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
