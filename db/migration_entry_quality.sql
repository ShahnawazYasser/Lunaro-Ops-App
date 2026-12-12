-- Chunks 15a + 15b — better daily entries.
-- WRITE-ONLY: review, then run once in the Supabase SQL editor. Safe to re-run.
--
-- ADDITIVE ONLY: new nullable/defaulted columns, and `create or replace` of two
-- functions whose signatures do not change. Nothing is dropped, renamed or
-- rewritten. The live app on master keeps working after this runs:
--   * save_shift_entry only touches the new columns when the caller sends their
--     keys. Old code never sends them, so an old-style insert gets the column
--     defaults and an old-style update keeps whatever is stored.
--   * log_entry_change only gains entries in its `tracked` list.

-- ─── 15a: real prices, "no sales", reasons for a gap ─────────────────────────
alter table public.shift_entries add column if not exists extra_price numeric(8,2);
alter table public.shift_entries add column if not exists no_sales boolean not null default false;
alter table public.shift_entries add column if not exists variance_reason text
  check (variance_reason in ('discount','free_given','short','tip_or_extra','event_prepaid','other'));
alter table public.shift_entries add column if not exists variance_note text;

-- ─── 15b: what else staff report ─────────────────────────────────────────────
alter table public.shift_entries add column if not exists customers_served int
  check (customers_served is null or customers_served between 0 and 2000);
alter table public.shift_entries add column if not exists paper_left int
  check (paper_left is null or paper_left between 0 and 5000);  -- prints left on the roll
alter table public.shift_entries add column if not exists issues text[] not null default '{}';
alter table public.shift_entries add column if not exists downtime_minutes int
  check (downtime_minutes is null or downtime_minutes between 0 and 900);
alter table public.venues add column if not exists paper_reorder_at int;  -- warn at or below

-- ─── save_shift_entry: same signature, new columns ───────────────────────────
create or replace function public.save_shift_entry(
  p_entry jsonb,
  p_expenses jsonb,
  p_entry_id uuid default null
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_entry_id is null then
    insert into public.shift_entries (
      user_id, entry_date, venue_id, event_name, clock_in, clock_out,
      total_prints, extra_prints, system_prints_500, system_prints_250,
      free_prints, waste_prints, price_charged, cash_received, bank_received,
      notes, last_edited_by, last_edited_at,
      extra_price, no_sales, variance_reason, variance_note,
      customers_served, paper_left, issues, downtime_minutes
    ) values (
      (p_entry->>'user_id')::uuid,
      (p_entry->>'entry_date')::date,
      p_entry->>'venue_id',
      p_entry->>'event_name',
      nullif(p_entry->>'clock_in', '')::time,
      nullif(p_entry->>'clock_out', '')::time,
      (p_entry->>'total_prints')::int,
      (p_entry->>'extra_prints')::int,
      (p_entry->>'system_prints_500')::int,
      (p_entry->>'system_prints_250')::int,
      (p_entry->>'free_prints')::int,
      (p_entry->>'waste_prints')::int,
      (p_entry->>'price_charged')::numeric,
      (p_entry->>'cash_received')::numeric,
      (p_entry->>'bank_received')::numeric,
      p_entry->>'notes',
      (p_entry->>'last_edited_by')::uuid,
      (p_entry->>'last_edited_at')::timestamptz,
      (p_entry->>'extra_price')::numeric,
      coalesce((p_entry->>'no_sales')::boolean, false),
      p_entry->>'variance_reason',
      p_entry->>'variance_note',
      (p_entry->>'customers_served')::int,
      (p_entry->>'paper_left')::int,
      coalesce(array(select jsonb_array_elements_text(p_entry->'issues')), '{}'::text[]),
      (p_entry->>'downtime_minutes')::int
    )
    returning id into v_id;
  else
    update public.shift_entries set
      venue_id          = p_entry->>'venue_id',
      event_name        = p_entry->>'event_name',
      clock_in          = nullif(p_entry->>'clock_in', '')::time,
      clock_out         = nullif(p_entry->>'clock_out', '')::time,
      total_prints      = (p_entry->>'total_prints')::int,
      extra_prints      = (p_entry->>'extra_prints')::int,
      system_prints_500 = (p_entry->>'system_prints_500')::int,
      system_prints_250 = (p_entry->>'system_prints_250')::int,
      free_prints       = (p_entry->>'free_prints')::int,
      waste_prints      = (p_entry->>'waste_prints')::int,
      price_charged     = (p_entry->>'price_charged')::numeric,
      cash_received     = (p_entry->>'cash_received')::numeric,
      bank_received     = (p_entry->>'bank_received')::numeric,
      notes             = p_entry->>'notes',
      last_edited_by    = case when p_entry ? 'last_edited_by'
                               then (p_entry->>'last_edited_by')::uuid else last_edited_by end,
      last_edited_at    = case when p_entry ? 'last_edited_at'
                               then (p_entry->>'last_edited_at')::timestamptz else last_edited_at end,
      -- New columns: only changed when the caller sends the key.
      extra_price       = case when p_entry ? 'extra_price'
                               then (p_entry->>'extra_price')::numeric else extra_price end,
      no_sales          = case when p_entry ? 'no_sales'
                               then coalesce((p_entry->>'no_sales')::boolean, false) else no_sales end,
      variance_reason   = case when p_entry ? 'variance_reason'
                               then p_entry->>'variance_reason' else variance_reason end,
      variance_note     = case when p_entry ? 'variance_note'
                               then p_entry->>'variance_note' else variance_note end,
      customers_served  = case when p_entry ? 'customers_served'
                               then (p_entry->>'customers_served')::int else customers_served end,
      paper_left        = case when p_entry ? 'paper_left'
                               then (p_entry->>'paper_left')::int else paper_left end,
      issues            = case when p_entry ? 'issues'
                               then coalesce(array(select jsonb_array_elements_text(p_entry->'issues')), '{}'::text[])
                               else issues end,
      downtime_minutes  = case when p_entry ? 'downtime_minutes'
                               then (p_entry->>'downtime_minutes')::int else downtime_minutes end
    where id = p_entry_id
    returning id into v_id;

    if v_id is null then
      raise exception 'shift entry % not found', p_entry_id using errcode = 'P0002';
    end if;
  end if;

  perform public.replace_entry_expenses(v_id, coalesce(p_expenses, '[]'::jsonb));
  return v_id;
end;
$$;

revoke all on function public.save_shift_entry(jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.save_shift_entry(jsonb, jsonb, uuid) to service_role;

-- ─── Audit trigger: track the new columns (nothing else changes) ─────────────
create or replace function public.log_entry_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  tracked constant text[] := array[
    'venue_id', 'event_name', 'entry_date', 'clock_in', 'clock_out',
    'total_prints', 'extra_prints', 'system_prints_500', 'system_prints_250',
    'free_prints', 'waste_prints', 'price_charged',
    'cash_received', 'bank_received', 'notes', 'cash_collected',
    'extra_price', 'no_sales', 'variance_reason', 'variance_note',
    'customers_served', 'paper_left', 'issues', 'downtime_minutes'
  ];
  f         text;
  o         jsonb;
  n         jsonb;
  diff      jsonb := '{}'::jsonb;
  raw_actor text;
  actor     uuid;
begin
  begin
    raw_actor := nullif(current_setting('app.actor_id', true), '');
    if raw_actor is null then
      raw_actor := nullif(
        nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-actor-id',
        ''
      );
    end if;
    if raw_actor is not null then
      select u.id into actor from public.users u where u.id = raw_actor::uuid;
    end if;
  exception when others then
    actor := null;
  end;

  begin
    if tg_op = 'INSERT' then
      n := to_jsonb(new);
      foreach f in array tracked loop
        if n -> f <> 'null'::jsonb then
          diff := diff || jsonb_build_object(
            f, jsonb_build_object('from', 'null'::jsonb, 'to', n -> f)
          );
        end if;
      end loop;

      insert into public.entry_audit (entry_id, entry_date, actor_id, action, changed, was_collected)
      values (new.id, new.entry_date, actor, 'insert', diff, false);

    elsif tg_op = 'UPDATE' then
      o := to_jsonb(old);
      n := to_jsonb(new);
      foreach f in array tracked loop
        if o -> f is distinct from n -> f then
          diff := diff || jsonb_build_object(
            f, jsonb_build_object('from', o -> f, 'to', n -> f)
          );
        end if;
      end loop;

      if diff <> '{}'::jsonb then
        insert into public.entry_audit (entry_id, entry_date, actor_id, action, changed, was_collected)
        values (new.id, new.entry_date, actor, 'update', diff, coalesce(old.cash_collected, false));
      end if;

    else -- DELETE
      o := to_jsonb(old);
      foreach f in array tracked loop
        if o -> f <> 'null'::jsonb then
          diff := diff || jsonb_build_object(
            f, jsonb_build_object('from', o -> f, 'to', 'null'::jsonb)
          );
        end if;
      end loop;

      insert into public.entry_audit (entry_id, entry_date, actor_id, action, changed, was_collected)
      values (old.id, old.entry_date, actor, 'delete', diff, coalesce(old.cash_collected, false));
    end if;
  exception when others then
    raise warning 'log_entry_change failed for shift_entries %: %', tg_op, sqlerrm;
  end;

  return null;
end;
$$;

-- Helps the dashboard's all-time "cash to collect" lookup.
create index if not exists shift_entries_uncollected_idx
  on public.shift_entries (user_id) where cash_collected = false;
