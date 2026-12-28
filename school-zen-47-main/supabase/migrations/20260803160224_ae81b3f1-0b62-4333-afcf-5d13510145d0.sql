
-- ENUMS
CREATE TYPE public.app_role AS ENUM ('super_admin','principal','accountant','teacher','parent','student');
CREATE TYPE public.fee_frequency AS ENUM ('monthly','quarterly','half_yearly','annual','one_time');
CREATE TYPE public.payment_method AS ENUM ('cash','upi','card','cheque','bank_transfer');
CREATE TYPE public.attendance_status AS ENUM ('present','absent','late','half_day');

-- PROFILES
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY,
  full_name text NOT NULL DEFAULT 'New User',
  email text,
  phone text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "profiles_read" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

-- ROLES
CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('super_admin','principal','accountant','teacher')
  );
$$;

CREATE POLICY "roles_read" ON public.user_roles FOR SELECT TO authenticated USING (true);

-- Bootstrap: creates profile + role for the signed-in user.
-- The very first account becomes super_admin; later accounts default to teacher.
CREATE OR REPLACE FUNCTION public.bootstrap_current_user(_full_name text, _email text)
RETURNS public.app_role LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _uid uuid := auth.uid();
  _role public.app_role;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  INSERT INTO public.profiles (id, full_name, email)
  VALUES (_uid, COALESCE(NULLIF(_full_name,''),'New User'), _email)
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(NULLIF(EXCLUDED.full_name,''), public.profiles.full_name),
    email = COALESCE(EXCLUDED.email, public.profiles.email);

  SELECT role INTO _role FROM public.user_roles WHERE user_id = _uid LIMIT 1;
  IF _role IS NOT NULL THEN RETURN _role; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_roles) THEN
    _role := 'super_admin';
  ELSE
    _role := 'teacher';
  END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, _role)
  ON CONFLICT DO NOTHING;
  RETURN _role;
END;
$$;
GRANT EXECUTE ON FUNCTION public.bootstrap_current_user(text, text) TO authenticated;

-- ACADEMIC STRUCTURE
CREATE TABLE public.academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_current boolean NOT NULL DEFAULT false
);
CREATE TABLE public.classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE public.sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE (class_id, name)
);

-- STUDENTS
CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_no text NOT NULL UNIQUE,
  student_code text NOT NULL UNIQUE,
  roll_no text,
  first_name text NOT NULL,
  last_name text NOT NULL,
  gender text,
  dob date,
  blood_group text,
  photo_url text,
  class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL,
  section_id uuid REFERENCES public.sections(id) ON DELETE SET NULL,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  father_name text,
  mother_name text,
  guardian_phone text,
  guardian_email text,
  address text,
  emergency_contact text,
  admission_date date NOT NULL DEFAULT CURRENT_DATE,
  transport_opted boolean NOT NULL DEFAULT false,
  hostel_opted boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX students_search_idx ON public.students (admission_no, first_name, last_name, guardian_phone);

-- FEES
CREATE TABLE public.fee_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  code text NOT NULL UNIQUE,
  default_frequency public.fee_frequency NOT NULL DEFAULT 'annual',
  is_optional boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE public.fee_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  academic_year_id uuid NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid REFERENCES public.sections(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.fee_structure_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  structure_id uuid NOT NULL REFERENCES public.fee_structures(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  frequency public.fee_frequency NOT NULL DEFAULT 'annual',
  due_day int NOT NULL DEFAULT 10
);
CREATE TABLE public.fee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.fee_categories(id) ON DELETE CASCADE,
  structure_id uuid REFERENCES public.fee_structures(id) ON DELETE SET NULL,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  period_label text NOT NULL DEFAULT 'Annual',
  amount numeric(12,2) NOT NULL DEFAULT 0,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  scholarship numeric(12,2) NOT NULL DEFAULT 0,
  fine numeric(12,2) NOT NULL DEFAULT 0,
  late_fee numeric(12,2) NOT NULL DEFAULT 0,
  paid_amount numeric(12,2) NOT NULL DEFAULT 0,
  due_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fee_assignments_student_idx ON public.fee_assignments (student_id);

CREATE TABLE public.fee_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL,
  method public.payment_method NOT NULL DEFAULT 'cash',
  paid_on date NOT NULL DEFAULT CURRENT_DATE,
  reference_no text,
  remarks text,
  collected_by uuid,
  collected_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fee_payments_student_idx ON public.fee_payments (student_id);
CREATE INDEX fee_payments_date_idx ON public.fee_payments (paid_on);

CREATE TABLE public.payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES public.fee_payments(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES public.fee_assignments(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL
);

CREATE SEQUENCE public.receipt_seq START 1001;
CREATE TABLE public.receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_no text NOT NULL UNIQUE DEFAULT ('WES/' || to_char(now(),'YY') || '/' || nextval('public.receipt_seq')),
  payment_id uuid NOT NULL REFERENCES public.fee_payments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  issued_on date NOT NULL DEFAULT CURRENT_DATE,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  balance_after numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ATTENDANCE
CREATE TABLE public.attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE,
  status public.attendance_status NOT NULL DEFAULT 'present',
  remarks text,
  marked_by uuid,
  UNIQUE (student_id, date)
);

-- ACADEMICS
CREATE TABLE public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL,
  class_id uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  UNIQUE (code, class_id)
);
CREATE TABLE public.exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE CASCADE,
  start_date date,
  end_date date,
  max_marks numeric(6,2) NOT NULL DEFAULT 100
);
CREATE TABLE public.marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  marks_obtained numeric(6,2) NOT NULL DEFAULT 0,
  max_marks numeric(6,2) NOT NULL DEFAULT 100,
  grade text,
  UNIQUE (exam_id, student_id, subject_id)
);

-- NOTIFICATIONS / DOCS / AUDIT
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text,
  type text NOT NULL DEFAULT 'announcement',
  audience text NOT NULL DEFAULT 'all',
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  due_date date,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  name text NOT NULL,
  file_path text NOT NULL,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  user_name text,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- GRANTS + RLS for school data tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'academic_years','classes','sections','students','fee_categories','fee_structures',
    'fee_structure_items','fee_assignments','fee_payments','payment_allocations','receipts',
    'attendance','subjects','exams','marks','notifications','documents','audit_logs'
  ] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)', t||'_read', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_staff(auth.uid()))', t||'_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()))', t||'_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_staff(auth.uid()))', t||'_delete', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE public.receipt_seq TO authenticated, service_role;

-- ================= DEMO DATA =================
INSERT INTO public.academic_years (id, name, start_date, end_date, is_current) VALUES
 ('11111111-1111-1111-1111-111111111111','2026-2027','2026-04-01','2027-03-31', true),
 ('11111111-1111-1111-1111-111111111112','2025-2026','2025-04-01','2026-03-31', false);

INSERT INTO public.classes (id, name, sort_order) VALUES
 ('22222222-0000-0000-0000-000000000001','Class 1',1),
 ('22222222-0000-0000-0000-000000000002','Class 2',2),
 ('22222222-0000-0000-0000-000000000005','Class 5',5),
 ('22222222-0000-0000-0000-000000000008','Class 8',8),
 ('22222222-0000-0000-0000-000000000010','Class 10',10);

INSERT INTO public.sections (id, class_id, name) VALUES
 ('33333333-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000001','A'),
 ('33333333-0000-0000-0000-000000000002','22222222-0000-0000-0000-000000000001','B'),
 ('33333333-0000-0000-0000-000000000003','22222222-0000-0000-0000-000000000002','A'),
 ('33333333-0000-0000-0000-000000000004','22222222-0000-0000-0000-000000000005','A'),
 ('33333333-0000-0000-0000-000000000005','22222222-0000-0000-0000-000000000008','A'),
 ('33333333-0000-0000-0000-000000000006','22222222-0000-0000-0000-000000000010','A');

INSERT INTO public.fee_categories (id, name, code, default_frequency, is_optional, sort_order) VALUES
 ('44444444-0000-0000-0000-000000000001','Admission Fee','ADM','one_time',false,1),
 ('44444444-0000-0000-0000-000000000002','Tuition Fee','TUI','monthly',false,2),
 ('44444444-0000-0000-0000-000000000003','Computer Fee','COM','quarterly',false,3),
 ('44444444-0000-0000-0000-000000000004','Sports Fee','SPT','annual',false,4),
 ('44444444-0000-0000-0000-000000000005','Library Fee','LIB','annual',false,5),
 ('44444444-0000-0000-0000-000000000006','Laboratory Fee','LAB','half_yearly',false,6),
 ('44444444-0000-0000-0000-000000000007','Exam Fee','EXM','half_yearly',false,7),
 ('44444444-0000-0000-0000-000000000008','Annual Fee','ANN','annual',false,8),
 ('44444444-0000-0000-0000-000000000009','Transport Fee','TRN','monthly',true,9),
 ('44444444-0000-0000-0000-000000000010','Hostel Fee','HOS','quarterly',true,10),
 ('44444444-0000-0000-0000-000000000011','Other Charges','OTH','one_time',true,11),
 ('44444444-0000-0000-0000-000000000012','Late Fee','LTF','one_time',true,12),
 ('44444444-0000-0000-0000-000000000013','Fine','FIN','one_time',true,13);

INSERT INTO public.fee_structures (id, name, academic_year_id, class_id)
SELECT gen_random_uuid(), c.name || ' Fee Structure 2026-2027', '11111111-1111-1111-1111-111111111111', c.id
FROM public.classes c;

-- Items: tuition scales with class level
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000002', 1200 + (c.sort_order * 150), 'monthly', 10
FROM public.fee_structures s JOIN public.classes c ON c.id = s.class_id;
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000001', 5000, 'one_time', 15 FROM public.fee_structures s;
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000003', 900, 'quarterly', 10 FROM public.fee_structures s;
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000004', 1500, 'annual', 20 FROM public.fee_structures s;
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000005', 800, 'annual', 20 FROM public.fee_structures s;
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000006', 1100, 'half_yearly', 10 FROM public.fee_structures s;
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000007', 700, 'half_yearly', 10 FROM public.fee_structures s;
INSERT INTO public.fee_structure_items (structure_id, category_id, amount, frequency, due_day)
SELECT s.id, '44444444-0000-0000-0000-000000000008', 3000, 'annual', 30 FROM public.fee_structures s;

-- Students
INSERT INTO public.students (admission_no, student_code, roll_no, first_name, last_name, gender, dob, blood_group,
  class_id, section_id, academic_year_id, father_name, mother_name, guardian_phone, guardian_email, address,
  emergency_contact, admission_date, transport_opted)
VALUES
 ('WES-2026-001','STU1001','1','Aarav','Sharma','Male','2018-05-12','O+','22222222-0000-0000-0000-000000000001','33333333-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Rajesh Sharma','Meena Sharma','9822011001','rajesh.sharma@example.com','12 Shivaji Nagar, Pune','9822099001','2026-04-05', true),
 ('WES-2026-002','STU1002','2','Diya','Patel','Female','2018-08-21','A+','22222222-0000-0000-0000-000000000001','33333333-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Nikhil Patel','Sonal Patel','9822011002','nikhil.patel@example.com','44 Kothrud, Pune','9822099002','2026-04-05', false),
 ('WES-2026-003','STU1003','3','Vivaan','Deshmukh','Male','2018-01-09','B+','22222222-0000-0000-0000-000000000001','33333333-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','Sanjay Deshmukh','Anita Deshmukh','9822011003','sanjay.d@example.com','7 Baner Road, Pune','9822099003','2026-04-06', true),
 ('WES-2026-004','STU1004','1','Ananya','Iyer','Female','2017-03-14','AB+','22222222-0000-0000-0000-000000000002','33333333-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','Ramesh Iyer','Lakshmi Iyer','9822011004','ramesh.iyer@example.com','21 Aundh, Pune','9822099004','2026-04-06', false),
 ('WES-2026-005','STU1005','2','Kabir','Khan','Male','2017-11-02','O-','22222222-0000-0000-0000-000000000002','33333333-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','Imran Khan','Sara Khan','9822011005','imran.khan@example.com','9 Camp, Pune','9822099005','2026-04-07', true),
 ('WES-2026-006','STU1006','1','Ishaan','Joshi','Male','2014-06-25','A-','22222222-0000-0000-0000-000000000005','33333333-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','Mahesh Joshi','Kavita Joshi','9822011006','mahesh.joshi@example.com','5 Wakad, Pune','9822099006','2026-04-07', false),
 ('WES-2026-007','STU1007','2','Saanvi','Rao','Female','2014-09-30','B-','22222222-0000-0000-0000-000000000005','33333333-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','Vikram Rao','Divya Rao','9822011007','vikram.rao@example.com','16 Hinjewadi, Pune','9822099007','2026-04-08', true),
 ('WES-2026-008','STU1008','1','Arjun','Gupta','Male','2011-02-18','O+','22222222-0000-0000-0000-000000000008','33333333-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','Amit Gupta','Neha Gupta','9822011008','amit.gupta@example.com','32 Viman Nagar, Pune','9822099008','2026-04-08', false),
 ('WES-2026-009','STU1009','2','Myra','Nair','Female','2011-07-07','A+','22222222-0000-0000-0000-000000000008','33333333-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','Suresh Nair','Priya Nair','9822011009','suresh.nair@example.com','18 Kalyani Nagar, Pune','9822099009','2026-04-09', true),
 ('WES-2026-010','STU1010','1','Reyansh','Verma','Male','2009-12-11','B+','22222222-0000-0000-0000-000000000010','33333333-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111','Alok Verma','Shweta Verma','9822011010','alok.verma@example.com','3 Kharadi, Pune','9822099010','2026-04-09', false),
 ('WES-2026-011','STU1011','2','Aadhya','Kulkarni','Female','2009-04-03','AB-','22222222-0000-0000-0000-000000000010','33333333-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111','Prasad Kulkarni','Rupali Kulkarni','9822011011','prasad.k@example.com','27 Karve Nagar, Pune','9822099011','2026-04-10', true),
 ('WES-2026-012','STU1012','3','Kiaan','Bose','Male','2009-10-19','O+','22222222-0000-0000-0000-000000000010','33333333-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111','Dipankar Bose','Ritu Bose','9822011012','d.bose@example.com','11 Magarpatta, Pune','9822099012','2026-04-10', false);

-- Ledger lines from structures
-- monthly (12 periods Apr-Mar)
INSERT INTO public.fee_assignments (student_id, category_id, structure_id, academic_year_id, period_label, amount, due_date)
SELECT st.id, i.category_id, s.id, '11111111-1111-1111-1111-111111111111',
       to_char(make_date(2026,4,1) + (m || ' month')::interval, 'Mon YYYY'),
       i.amount,
       (make_date(2026,4,1) + (m || ' month')::interval)::date + (i.due_day - 1)
FROM public.students st
JOIN public.fee_structures s ON s.class_id = st.class_id
JOIN public.fee_structure_items i ON i.structure_id = s.id AND i.frequency = 'monthly'
CROSS JOIN generate_series(0,11) AS m;

-- quarterly
INSERT INTO public.fee_assignments (student_id, category_id, structure_id, academic_year_id, period_label, amount, due_date)
SELECT st.id, i.category_id, s.id, '11111111-1111-1111-1111-111111111111',
       'Q' || (q+1) || ' 2026-27', i.amount,
       (make_date(2026,4,1) + ((q*3) || ' month')::interval)::date + (i.due_day - 1)
FROM public.students st
JOIN public.fee_structures s ON s.class_id = st.class_id
JOIN public.fee_structure_items i ON i.structure_id = s.id AND i.frequency = 'quarterly'
CROSS JOIN generate_series(0,3) AS q;

-- half yearly
INSERT INTO public.fee_assignments (student_id, category_id, structure_id, academic_year_id, period_label, amount, due_date)
SELECT st.id, i.category_id, s.id, '11111111-1111-1111-1111-111111111111',
       CASE h WHEN 0 THEN 'H1 2026-27' ELSE 'H2 2026-27' END, i.amount,
       (make_date(2026,4,1) + ((h*6) || ' month')::interval)::date + (i.due_day - 1)
FROM public.students st
JOIN public.fee_structures s ON s.class_id = st.class_id
JOIN public.fee_structure_items i ON i.structure_id = s.id AND i.frequency = 'half_yearly'
CROSS JOIN generate_series(0,1) AS h;

-- annual + one time
INSERT INTO public.fee_assignments (student_id, category_id, structure_id, academic_year_id, period_label, amount, due_date)
SELECT st.id, i.category_id, s.id, '11111111-1111-1111-1111-111111111111',
       CASE WHEN i.frequency = 'annual' THEN 'Annual 2026-27' ELSE 'One Time' END, i.amount,
       make_date(2026,4,1) + (i.due_day - 1)
FROM public.students st
JOIN public.fee_structures s ON s.class_id = st.class_id
JOIN public.fee_structure_items i ON i.structure_id = s.id AND i.frequency IN ('annual','one_time');

-- Some discounts / scholarships
UPDATE public.fee_assignments SET discount = 200
 WHERE student_id IN (SELECT id FROM public.students WHERE admission_no IN ('WES-2026-002','WES-2026-007'))
   AND period_label = 'Annual 2026-27';
UPDATE public.fee_assignments SET scholarship = 500
 WHERE student_id IN (SELECT id FROM public.students WHERE admission_no = 'WES-2026-010');

-- Fines / late fees on overdue lines
UPDATE public.fee_assignments SET late_fee = 100, fine = 50
 WHERE due_date < CURRENT_DATE AND paid_amount = 0 AND period_label LIKE 'Apr%';

-- Demo payments: pay the earliest lines for the first 8 students
DO $$
DECLARE
  s record;
  a record;
  pay_id uuid;
  remaining numeric;
  total numeric;
  m public.payment_method;
  methods public.payment_method[] := ARRAY['cash','upi','card','cheque','bank_transfer']::public.payment_method[];
  i int := 0;
BEGIN
  FOR s IN SELECT id, admission_no FROM public.students ORDER BY admission_no LIMIT 8 LOOP
    i := i + 1;
    m := methods[1 + (i % 5)];
    total := 0;
    INSERT INTO public.fee_payments (student_id, amount, method, paid_on, reference_no, remarks, collected_by_name)
    VALUES (s.id, 0, m, CURRENT_DATE - (i % 20), 'REF' || 100000 + i, 'Opening collection', 'Front Desk')
    RETURNING id INTO pay_id;

    FOR a IN SELECT * FROM public.fee_assignments WHERE student_id = s.id ORDER BY due_date LIMIT (3 + (i % 3)) LOOP
      remaining := a.amount + a.fine + a.late_fee - a.discount - a.scholarship - a.paid_amount;
      IF remaining > 0 THEN
        INSERT INTO public.payment_allocations (payment_id, assignment_id, amount) VALUES (pay_id, a.id, remaining);
        UPDATE public.fee_assignments SET paid_amount = paid_amount + remaining WHERE id = a.id;
        total := total + remaining;
      END IF;
    END LOOP;

    UPDATE public.fee_payments SET amount = total WHERE id = pay_id;
    INSERT INTO public.receipts (payment_id, student_id, issued_on, total_amount, balance_after)
    SELECT pay_id, s.id, CURRENT_DATE - (i % 20), total,
      COALESCE((SELECT SUM(amount + fine + late_fee - discount - scholarship - paid_amount)
                FROM public.fee_assignments WHERE student_id = s.id), 0);
  END LOOP;
END $$;

-- Attendance for last 20 days
INSERT INTO public.attendance (student_id, date, status)
SELECT st.id, d::date,
  CASE WHEN (extract(day from d)::int + length(st.first_name)) % 11 = 0 THEN 'absent'
       WHEN (extract(day from d)::int + length(st.first_name)) % 7 = 0 THEN 'late'
       WHEN (extract(day from d)::int + length(st.first_name)) % 13 = 0 THEN 'half_day'
       ELSE 'present' END::public.attendance_status
FROM public.students st
CROSS JOIN generate_series(CURRENT_DATE - 19, CURRENT_DATE, interval '1 day') d
WHERE extract(dow from d) NOT IN (0);

-- Subjects
INSERT INTO public.subjects (name, code, class_id)
SELECT x.name, x.code, c.id FROM public.classes c,
 (VALUES ('English','ENG'),('Mathematics','MAT'),('Science','SCI'),('Social Studies','SST'),('Computer','CMP')) AS x(name, code);

INSERT INTO public.exams (id, name, academic_year_id, start_date, end_date, max_marks) VALUES
 ('55555555-0000-0000-0000-000000000001','Unit Test 1','11111111-1111-1111-1111-111111111111','2026-07-06','2026-07-11',50),
 ('55555555-0000-0000-0000-000000000002','Half Yearly','11111111-1111-1111-1111-111111111111','2026-10-05','2026-10-16',100);

INSERT INTO public.marks (exam_id, student_id, subject_id, marks_obtained, max_marks, grade)
SELECT e.id, st.id, sub.id,
  LEAST(e.max_marks, round((e.max_marks * (0.55 + ((length(st.first_name) + length(sub.code)) % 9) / 20.0))::numeric, 0)),
  e.max_marks,
  CASE WHEN ((length(st.first_name) + length(sub.code)) % 9) >= 7 THEN 'A+'
       WHEN ((length(st.first_name) + length(sub.code)) % 9) >= 5 THEN 'A'
       WHEN ((length(st.first_name) + length(sub.code)) % 9) >= 3 THEN 'B'
       ELSE 'C' END
FROM public.exams e
JOIN public.students st ON true
JOIN public.subjects sub ON sub.class_id = st.class_id;

INSERT INTO public.notifications (title, body, type, audience, due_date) VALUES
 ('Fee due reminder - April instalment','April tuition instalments are due. Please pay at the accounts office or online.','fee_due','parents', CURRENT_DATE + 5),
 ('Annual Sports Day','Annual Sports Day will be held on the school ground. All students must attend in sports uniform.','announcement','all', CURRENT_DATE + 21),
 ('Half Yearly exam schedule released','The Half Yearly examination timetable is now available in the academics section.','exam','all', CURRENT_DATE + 30),
 ('Parent-Teacher Meeting','PTM for all classes this Saturday between 9 AM and 1 PM.','announcement','parents', CURRENT_DATE + 4);
