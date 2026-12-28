CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE TABLE public.teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  full_name text NOT NULL,
  code text NOT NULL UNIQUE,
  email text,
  phone text,
  max_periods_per_week integer NOT NULL DEFAULT 30,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teachers TO authenticated;
GRANT ALL ON public.teachers TO service_role;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view teachers" ON public.teachers FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Admins can insert teachers" ON public.teachers FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can update teachers" ON public.teachers FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal')) WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can delete teachers" ON public.teachers FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));

CREATE TABLE public.teacher_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, subject_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_subjects TO authenticated;
GRANT ALL ON public.teacher_subjects TO service_role;
ALTER TABLE public.teacher_subjects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view teacher subjects" ON public.teacher_subjects FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Admins can insert teacher subjects" ON public.teacher_subjects FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can update teacher subjects" ON public.teacher_subjects FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal')) WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can delete teacher subjects" ON public.teacher_subjects FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));

CREATE TABLE public.timetable_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_no integer NOT NULL UNIQUE,
  label text NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  is_break boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.timetable_periods TO authenticated;
GRANT ALL ON public.timetable_periods TO service_role;
ALTER TABLE public.timetable_periods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view periods" ON public.timetable_periods FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Admins can insert periods" ON public.timetable_periods FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can update periods" ON public.timetable_periods FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal')) WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can delete periods" ON public.timetable_periods FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));

CREATE TABLE public.timetable_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid REFERENCES public.academic_years(id) ON DELETE SET NULL,
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id uuid REFERENCES public.sections(id) ON DELETE CASCADE,
  day_of_week integer NOT NULL,
  period_id uuid NOT NULL REFERENCES public.timetable_periods(id) ON DELETE CASCADE,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  teacher_id uuid REFERENCES public.teachers(id) ON DELETE SET NULL,
  room text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX timetable_entries_slot_uniq ON public.timetable_entries (class_id, COALESCE(section_id,'00000000-0000-0000-0000-000000000000'::uuid), day_of_week, period_id);
CREATE UNIQUE INDEX timetable_entries_teacher_slot_uniq ON public.timetable_entries (teacher_id, day_of_week, period_id) WHERE teacher_id IS NOT NULL;
CREATE INDEX timetable_entries_teacher_idx ON public.timetable_entries (teacher_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.timetable_entries TO authenticated;
GRANT ALL ON public.timetable_entries TO service_role;
ALTER TABLE public.timetable_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can view timetable" ON public.timetable_entries FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Admins can insert timetable" ON public.timetable_entries FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can update timetable" ON public.timetable_entries FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal')) WITH CHECK (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));
CREATE POLICY "Admins can delete timetable" ON public.timetable_entries FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'principal'));

CREATE TRIGGER update_teachers_updated_at BEFORE UPDATE ON public.teachers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER update_timetable_entries_updated_at BEFORE UPDATE ON public.timetable_entries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.timetable_periods (period_no, label, start_time, end_time, is_break) VALUES
  (1,'Period 1','08:00','08:45',false),
  (2,'Period 2','08:45','09:30',false),
  (3,'Period 3','09:30','10:15',false),
  (4,'Short Break','10:15','10:30',true),
  (5,'Period 4','10:30','11:15',false),
  (6,'Period 5','11:15','12:00',false),
  (7,'Lunch','12:00','12:40',true),
  (8,'Period 6','12:40','13:25',false),
  (9,'Period 7','13:25','14:10',false);

INSERT INTO public.teachers (full_name, code, email, phone, max_periods_per_week) VALUES
  ('Anita Deshmukh','TCH-001','anita.deshmukh@westernenglishschool.edu.in','+91 98200 11001',30),
  ('Rakesh Kulkarni','TCH-002','rakesh.kulkarni@westernenglishschool.edu.in','+91 98200 11002',28),
  ('Priya Nair','TCH-003','priya.nair@westernenglishschool.edu.in','+91 98200 11003',30),
  ('Suresh Patil','TCH-004','suresh.patil@westernenglishschool.edu.in','+91 98200 11004',24),
  ('Meera Joshi','TCH-005','meera.joshi@westernenglishschool.edu.in','+91 98200 11005',30),
  ('Imran Sheikh','TCH-006','imran.sheikh@westernenglishschool.edu.in','+91 98200 11006',26);