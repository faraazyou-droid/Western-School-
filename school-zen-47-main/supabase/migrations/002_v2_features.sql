-- 002_v2_features.sql — OnFees-style features on top of the prototype schema.

-- ---------- School settings (replaces hard-coded SCHOOL constant) ----------
create table if not exists school_settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'Western English School',
  tagline text, address text, phone text, email text, logo_url text,
  receipt_footer text default 'This is a computer generated receipt.',
  updated_at timestamptz default now()
);
insert into school_settings(id, name, tagline, address, phone, email)
values (1,'Western English School','Excellence · Discipline · Character',
        'Station Road, Pune, Maharashtra 411001','+91 20 2612 8800','office@westernenglishschool.edu.in')
on conflict do nothing;

-- ---------- Parent <-> student link (portal access) ----------
create table if not exists guardian_students (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  student_id uuid not null references students on delete cascade,
  relation text, unique (user_id, student_id)
);
create or replace function is_guardian_of(_user uuid, _student uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from guardian_students where user_id=_user and student_id=_student) $$;

-- ---------- Receipt / payment cancellation ----------
alter table fee_payments add column if not exists status text not null default 'active'
  check (status in ('active','cancelled'));
alter table fee_payments add column if not exists cancel_reason text;
alter table receipts add column if not exists status text not null default 'active'
  check (status in ('active','cancelled'));

-- ---------- Late fee rules ----------
create table if not exists late_fee_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category_id uuid references fee_categories,         -- null = applies to all heads
  grace_days int not null default 0,
  calc_type text not null check (calc_type in ('flat','per_day','percent')),
  value numeric(12,2) not null,                        -- flat amt, amt per day, or % of balance
  max_amount numeric(12,2),                            -- cap (optional)
  is_active boolean not null default true
);

-- Recomputes late_fee for every overdue, unpaid line. Idempotent; safe to run daily.
create or replace function apply_late_fees() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is not null and not is_finance(auth.uid()) then raise exception 'not allowed'; end if;
  with calc as (
    select a.id,
      (select least(coalesce(r.max_amount, 1e12),
         case r.calc_type
           when 'flat' then r.value
           when 'per_day' then r.value * greatest(0, current_date - a.due_date - r.grace_days)
           when 'percent' then round((a.amount - a.discount - a.scholarship - a.paid_amount) * r.value / 100, 2)
         end)
       from late_fee_rules r
       where r.is_active and (r.category_id is null or r.category_id = a.category_id)
         and current_date > a.due_date + r.grace_days
       order by r.category_id nulls last limit 1) as fee
    from fee_assignments a
    where a.amount + a.fine - a.discount - a.scholarship - a.paid_amount > 0
  )
  update fee_assignments a set late_fee = coalesce(c.fee, 0)
  from calc c where a.id = c.id and a.late_fee is distinct from coalesce(c.fee, 0);
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Concessions (rule-based discounts, applied to ledger lines) ----------
create table if not exists concession_types (
  id uuid primary key default gen_random_uuid(),
  name text not null, calc_type text not null check (calc_type in ('flat','percent')),
  value numeric(12,2) not null, category_id uuid references fee_categories, is_active boolean default true
);
create table if not exists student_concessions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students on delete cascade,
  concession_id uuid not null references concession_types,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_by uuid, approved_by uuid, created_at timestamptz default now(),
  unique (student_id, concession_id)
);
create or replace function approve_concession(_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare sc student_concessions; ct concession_types;
begin
  if not has_role(auth.uid(),'super_admin') and not has_role(auth.uid(),'principal') then
    raise exception 'only principal / admin can approve'; end if;
  select * into sc from student_concessions where id=_id for update;
  select * into ct from concession_types where id=sc.concession_id;
  update fee_assignments a set discount = case ct.calc_type
      when 'flat' then least(a.amount, ct.value)
      else round(a.amount * ct.value / 100, 2) end
    where a.student_id = sc.student_id and a.paid_amount = 0
      and (ct.category_id is null or a.category_id = ct.category_id);
  update student_concessions set status='approved', approved_by=auth.uid() where id=_id;
end $$;

-- ---------- Online payments (Razorpay) ----------
create table if not exists online_payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students,
  initiated_by uuid, amount numeric(12,2) not null,
  gateway text not null default 'razorpay',
  gateway_order_id text unique, gateway_payment_id text unique,
  status text not null default 'created' check (status in ('created','paid','failed')),
  receipt_id uuid references receipts, created_at timestamptz default now(), paid_at timestamptz
);

-- ---------- Reminders ----------
create table if not exists reminder_templates (
  id uuid primary key default gen_random_uuid(), name text not null,
  channel text not null check (channel in ('whatsapp','sms','email')),
  body text not null    -- placeholders: {{student}} {{parent}} {{balance}} {{due_date}} {{school}}
);
create table if not exists reminder_log (
  id uuid primary key default gen_random_uuid(),
  student_id uuid references students, channel text not null, to_address text,
  body text not null, status text not null default 'queued' check (status in ('queued','sent','failed')),
  provider_ref text, error text, created_at timestamptz default now(), sent_at timestamptz
);
insert into reminder_templates(name, channel, body)
select 'Fee due reminder','whatsapp',
 'Dear {{parent}}, fee of ₹{{balance}} for {{student}} is pending (oldest due {{due_date}}). Please pay at your earliest. – {{school}}'
where not exists (select 1 from reminder_templates);

-- ---------- THE core function: atomic fee collection ----------
-- Allocates oldest-due-first, stores any excess as student advance, issues the receipt.
-- Idempotent when _online_payment_id is supplied (webhook retries are safe).
create or replace function _collect_fee_internal(
  _student uuid, _amount numeric, _method payment_method, _paid_on date,
  _reference text, _remarks text, _collector uuid, _collector_name text,
  _online_payment_id uuid default null
) returns table (receipt_id uuid, receipt_no text)
language plpgsql security definer set search_path = public as $$
declare
  remaining numeric := _amount; pay_id uuid; rec_id uuid; rec_no text; bal numeric;
  line record; take numeric; op online_payments;
begin
  if _amount is null or _amount <= 0 then raise exception 'amount must be positive'; end if;

  if _online_payment_id is not null then
    select * into op from online_payments where id=_online_payment_id for update;
    if op.status = 'paid' then
      return query select r.id, r.receipt_no from receipts r where r.id = op.receipt_id; return;
    end if;
  end if;

  insert into fee_payments(student_id, amount, method, paid_on, reference_no, remarks, collected_by, collected_by_name)
  values (_student,_amount,_method,_paid_on,nullif(_reference,''),nullif(_remarks,''),_collector,_collector_name)
  returning id into pay_id;

  for line in
    select id, amount + fine + late_fee - discount - scholarship - paid_amount as due
    from fee_assignments where student_id=_student
      and amount + fine + late_fee - discount - scholarship - paid_amount > 0
    order by due_date, created_at for update
  loop
    exit when remaining <= 0;
    take := least(line.due, remaining);
    insert into payment_allocations(payment_id, assignment_id, amount) values (pay_id, line.id, take);
    update fee_assignments set paid_amount = paid_amount + take where id = line.id;
    remaining := remaining - take;
  end loop;

  if remaining > 0 then
    update students set advance_balance = advance_balance + remaining where id=_student;
  end if;

  select coalesce(sum(greatest(0, amount + fine + late_fee - discount - scholarship - paid_amount)),0)
    into bal from fee_assignments where student_id=_student;

  insert into receipts(payment_id, student_id, issued_on, total_amount, balance_after)
  values (pay_id,_student,_paid_on,_amount,bal) returning id, receipts.receipt_no into rec_id, rec_no;

  if _online_payment_id is not null then
    update online_payments set status='paid', paid_at=now(), receipt_id=rec_id where id=_online_payment_id;
  end if;

  insert into audit_logs(user_id,user_name,action,entity,entity_id,details)
  values (_collector,_collector_name,'collect_fee','receipt',rec_id,
          jsonb_build_object('amount',_amount,'method',_method,'advance',remaining));

  return query select rec_id, rec_no;
end $$;
revoke all on function _collect_fee_internal from public, anon, authenticated;
grant execute on function _collect_fee_internal to service_role;

-- Staff-facing wrapper (checks role from the JWT).
create or replace function collect_fee(
  _student uuid, _amount numeric, _method payment_method, _paid_on date,
  _reference text, _remarks text, _collector_name text
) returns table (receipt_id uuid, receipt_no text)
language plpgsql security definer set search_path = public as $$
begin
  if not is_finance(auth.uid()) then raise exception 'only finance staff can collect fees'; end if;
  return query select * from _collect_fee_internal(_student,_amount,_method,_paid_on,_reference,_remarks,
                                                   auth.uid(),_collector_name);
end $$;

-- Cancels a receipt and reverses its allocations.
create or replace function cancel_receipt(_receipt uuid, _reason text) returns void
language plpgsql security definer set search_path = public as $$
declare pay uuid; alloc record; paid_total numeric; adv_used numeric;
begin
  if not (has_role(auth.uid(),'super_admin') or has_role(auth.uid(),'principal')) then
    raise exception 'only principal / admin can cancel receipts'; end if;
  if coalesce(trim(_reason),'') = '' then raise exception 'reason required'; end if;
  select payment_id into pay from receipts where id=_receipt and status='active' for update;
  if pay is null then raise exception 'receipt not found or already cancelled'; end if;
  for alloc in select assignment_id, amount from payment_allocations where payment_id=pay loop
    update fee_assignments set paid_amount = greatest(0, paid_amount - alloc.amount) where id=alloc.assignment_id;
  end loop;
  select coalesce(sum(amount),0) into paid_total from payment_allocations where payment_id=pay;
  select amount - paid_total into adv_used from fee_payments where id=pay;
  if adv_used > 0 then
    update students set advance_balance = greatest(0, advance_balance - adv_used)
    where id=(select student_id from fee_payments where id=pay);
  end if;
  delete from payment_allocations where payment_id=pay;
  update fee_payments set status='cancelled', cancel_reason=_reason where id=pay;
  update receipts set status='cancelled' where id=_receipt;
  insert into audit_logs(user_id,action,entity,entity_id,details)
  values (auth.uid(),'cancel_receipt','receipt',_receipt,jsonb_build_object('reason',_reason));
end $$;

-- ---------- Row Level Security for new tables ----------
alter table school_settings enable row level security;
alter table guardian_students enable row level security;
alter table late_fee_rules enable row level security;
alter table concession_types enable row level security;
alter table student_concessions enable row level security;
alter table online_payments enable row level security;
alter table reminder_templates enable row level security;
alter table reminder_log enable row level security;

create policy "settings read" on school_settings for select using (true);
create policy "settings write" on school_settings for update using (has_role(auth.uid(),'super_admin'));
create policy "guardian own" on guardian_students for select using (user_id = auth.uid() or is_staff(auth.uid()));
create policy "guardian admin" on guardian_students for all using (has_role(auth.uid(),'super_admin'));
create policy "rules read" on late_fee_rules for select using (auth.uid() is not null);
create policy "rules write" on late_fee_rules for all using (is_finance(auth.uid()));
create policy "conc types read" on concession_types for select using (auth.uid() is not null);
create policy "conc types write" on concession_types for all using (is_finance(auth.uid()));
create policy "conc staff" on student_concessions for all using (is_finance(auth.uid()));
create policy "online own" on online_payments for select
  using (is_staff(auth.uid()) or is_guardian_of(auth.uid(), student_id));
create policy "templates staff" on reminder_templates for all using (is_finance(auth.uid()));
create policy "reminder log staff" on reminder_log for all using (is_finance(auth.uid()));

-- Parents may read ONLY their children's data. (Add staff policies for these tables
-- if your project does not already have them; the prototype's existing policies are unknown.)
create policy "parent reads children" on students for select using (is_guardian_of(auth.uid(), id));
create policy "parent reads ledger" on fee_assignments for select using (is_guardian_of(auth.uid(), student_id));
create policy "parent reads payments" on fee_payments for select using (is_guardian_of(auth.uid(), student_id));
create policy "parent reads receipts" on receipts for select using (is_guardian_of(auth.uid(), student_id));
create policy "parent reads attendance" on attendance for select using (is_guardian_of(auth.uid(), student_id));

-- Optional daily late-fee run (enable pg_cron in Supabase first):
-- select cron.schedule('late-fees','30 0 * * *','select apply_late_fees()');
