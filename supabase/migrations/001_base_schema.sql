-- 001_base_schema.sql
-- Reconstructed from the prototype's queries (types file was not in the zip).
-- Run ONLY on a fresh Supabase project. If your project already has these tables,
-- skip this file and run 002_v2_features.sql after comparing column names.

create type app_role as enum ('super_admin','principal','accountant','teacher','parent','student');
create type payment_method as enum ('cash','cheque','dd','upi','card','net_banking','online');
create type attendance_status as enum ('present','absent','late','leave');
create type fee_frequency as enum ('monthly','quarterly','half_yearly','annual','one_time');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text, email text, created_at timestamptz default now()
);
create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  role app_role not null, unique (user_id, role)
);

create or replace function has_role(_user uuid, _role app_role) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from user_roles where user_id=_user and role=_role) $$;

create or replace function is_staff(_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from user_roles where user_id=_user
   and role in ('super_admin','principal','accountant','teacher')) $$;

create or replace function is_finance(_user uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from user_roles where user_id=_user
   and role in ('super_admin','principal','accountant')) $$;

-- First user becomes super_admin, everyone after that is a parent until promoted.
create or replace function bootstrap_user(_user_id uuid, _full_name text, _email text)
returns app_role language plpgsql security definer set search_path = public as $$
declare r app_role;
begin
  insert into profiles(id, full_name, email) values (_user_id,_full_name,_email)
    on conflict (id) do update set full_name=excluded.full_name, email=excluded.email;
  select role into r from user_roles where user_id=_user_id order by role limit 1;
  if r is null then
    r := case when exists (select 1 from user_roles where role='super_admin')
              then 'parent' else 'super_admin' end;
    insert into user_roles(user_id, role) values (_user_id, r);
  end if;
  return r;
end $$;
revoke all on function bootstrap_user from public, anon, authenticated;
grant execute on function bootstrap_user to service_role;

create table academic_years (id uuid primary key default gen_random_uuid(), name text not null,
  start_date date not null, end_date date not null, is_current boolean default false);
create table classes (id uuid primary key default gen_random_uuid(), name text not null, sort_order int default 0);
create table sections (id uuid primary key default gen_random_uuid(), class_id uuid references classes on delete cascade, name text not null);
create table subjects (id uuid primary key default gen_random_uuid(), name text not null, code text not null,
  class_id uuid references classes on delete set null);

create table students (
  id uuid primary key default gen_random_uuid(),
  admission_no text unique not null, student_code text, roll_no text,
  first_name text not null, last_name text not null default '',
  gender text, dob date, admission_date date default current_date,
  class_id uuid references classes, section_id uuid references sections,
  academic_year_id uuid references academic_years,
  father_name text, mother_name text, guardian_phone text, guardian_email text, address text,
  status text not null default 'active',
  advance_balance numeric(12,2) not null default 0,
  created_at timestamptz default now()
);

create table fee_categories (id uuid primary key default gen_random_uuid(), name text not null, code text not null unique,
  default_frequency fee_frequency default 'monthly', sort_order int default 0);
create table fee_structures (id uuid primary key default gen_random_uuid(), name text not null,
  academic_year_id uuid references academic_years, class_id uuid references classes, created_at timestamptz default now());
create table fee_structure_items (id uuid primary key default gen_random_uuid(),
  structure_id uuid references fee_structures on delete cascade, category_id uuid references fee_categories,
  amount numeric(12,2) not null, frequency fee_frequency not null default 'monthly', due_day int not null default 10);

create table fee_assignments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students on delete cascade,
  category_id uuid references fee_categories, structure_id uuid references fee_structures,
  academic_year_id uuid references academic_years,
  period_label text, due_date date not null,
  amount numeric(12,2) not null, discount numeric(12,2) not null default 0,
  scholarship numeric(12,2) not null default 0, fine numeric(12,2) not null default 0,
  late_fee numeric(12,2) not null default 0, paid_amount numeric(12,2) not null default 0,
  created_at timestamptz default now()
);
create index on fee_assignments(student_id, due_date);

create table fee_payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students, amount numeric(12,2) not null check (amount > 0),
  method payment_method not null, paid_on date not null default current_date,
  reference_no text, remarks text, collected_by uuid, collected_by_name text,
  created_at timestamptz default now()
);
create table payment_allocations (id uuid primary key default gen_random_uuid(),
  payment_id uuid references fee_payments on delete cascade,
  assignment_id uuid references fee_assignments on delete cascade, amount numeric(12,2) not null);

create sequence receipt_seq start 1001;
create table receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_no text unique not null default ('RCP-' || to_char(now(),'YY') || '-' || lpad(nextval('receipt_seq')::text, 6, '0')),
  payment_id uuid references fee_payments, student_id uuid references students,
  issued_on date default current_date, total_amount numeric(12,2) not null,
  balance_after numeric(12,2) not null default 0, created_at timestamptz default now()
);

create table attendance (id uuid primary key default gen_random_uuid(),
  student_id uuid references students on delete cascade, date date not null,
  status attendance_status not null, unique (student_id, date));
create table exams (id uuid primary key default gen_random_uuid(), name text not null, start_date date, end_date date);
create table marks (id uuid primary key default gen_random_uuid(), exam_id uuid references exams on delete cascade,
  student_id uuid references students on delete cascade, subject_id uuid references subjects,
  marks_obtained numeric, max_marks numeric default 100, unique (exam_id, student_id, subject_id));
create table notifications (id uuid primary key default gen_random_uuid(), title text not null, body text,
  audience text default 'all', created_by uuid, created_at timestamptz default now());
create table audit_logs (id uuid primary key default gen_random_uuid(), user_id uuid, user_name text,
  action text, entity text, entity_id uuid, details jsonb, created_at timestamptz default now());

create table teachers (id uuid primary key default gen_random_uuid(), full_name text not null, code text not null unique,
  email text, phone text, max_periods_per_week int default 30, is_active boolean default true);
create table teacher_subjects (id uuid primary key default gen_random_uuid(),
  teacher_id uuid references teachers on delete cascade, subject_id uuid references subjects on delete cascade,
  unique (teacher_id, subject_id));
create table timetable_periods (id uuid primary key default gen_random_uuid(), period_no int not null,
  label text, start_time time, end_time time, is_break boolean default false);
create table timetable_entries (id uuid primary key default gen_random_uuid(),
  class_id uuid references classes on delete cascade, section_id uuid references sections on delete cascade,
  academic_year_id uuid references academic_years, day_of_week int not null,
  period_id uuid references timetable_periods on delete cascade,
  subject_id uuid references subjects, teacher_id uuid references teachers, room text);

-- ---------- RLS: staff full access on operational tables ----------
do $$
declare t text;
begin
  foreach t in array array['academic_years','classes','sections','subjects','students','fee_categories',
    'fee_structures','fee_structure_items','fee_assignments','fee_payments','payment_allocations','receipts',
    'attendance','exams','marks','notifications','teachers','teacher_subjects','timetable_periods','timetable_entries']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "staff all" on %I for all using (is_staff(auth.uid())) with check (is_staff(auth.uid()))', t);
  end loop;
end $$;
alter table profiles enable row level security;
alter table user_roles enable row level security;
alter table audit_logs enable row level security;
create policy "own profile" on profiles for select using (id = auth.uid() or is_staff(auth.uid()));
create policy "own roles" on user_roles for select using (user_id = auth.uid() or has_role(auth.uid(),'super_admin'));
create policy "admin roles" on user_roles for all using (has_role(auth.uid(),'super_admin'));
create policy "audit read" on audit_logs for select using (is_finance(auth.uid()));
create policy "audit insert" on audit_logs for insert with check (auth.uid() is not null);
-- Teachers should not move money: tighten payment tables to finance roles only.
drop policy "staff all" on fee_payments;      create policy "finance" on fee_payments for all using (is_finance(auth.uid()));
drop policy "staff all" on payment_allocations; create policy "finance" on payment_allocations for all using (is_finance(auth.uid()));
drop policy "staff all" on receipts;          create policy "finance" on receipts for all using (is_finance(auth.uid()));
drop policy "staff all" on fee_assignments;   create policy "finance" on fee_assignments for all using (is_finance(auth.uid()));
create policy "staff read ledger" on fee_assignments for select using (is_staff(auth.uid()));
