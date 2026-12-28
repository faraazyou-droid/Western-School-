
-- Restrict reads on sensitive tables to staff only
DROP POLICY IF EXISTS attendance_read ON public.attendance;
CREATE POLICY attendance_read ON public.attendance FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS audit_logs_read ON public.audit_logs;
CREATE POLICY audit_logs_read ON public.audit_logs FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS documents_read ON public.documents;
CREATE POLICY documents_read ON public.documents FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS fee_assignments_read ON public.fee_assignments;
CREATE POLICY fee_assignments_read ON public.fee_assignments FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS fee_payments_read ON public.fee_payments;
CREATE POLICY fee_payments_read ON public.fee_payments FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS marks_read ON public.marks;
CREATE POLICY marks_read ON public.marks FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS notifications_read ON public.notifications;
CREATE POLICY notifications_read ON public.notifications FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS payment_allocations_read ON public.payment_allocations;
CREATE POLICY payment_allocations_read ON public.payment_allocations FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS receipts_read ON public.receipts;
CREATE POLICY receipts_read ON public.receipts FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS students_read ON public.students;
CREATE POLICY students_read ON public.students FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));

DROP POLICY IF EXISTS profiles_read ON public.profiles;
CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_staff(auth.uid()));

DROP POLICY IF EXISTS roles_read ON public.user_roles;
CREATE POLICY roles_read ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_staff(auth.uid()));

-- Bootstrap must not be directly callable by signed-in users
REVOKE EXECUTE ON FUNCTION public.bootstrap_current_user(text, text) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.bootstrap_current_user(text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.bootstrap_current_user(text, text) FROM anon;

-- Server-side variant: caller identity is passed explicitly by trusted server code
CREATE OR REPLACE FUNCTION public.bootstrap_user(_user_id uuid, _full_name text, _email text)
RETURNS app_role
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _role public.app_role;
BEGIN
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Missing user'; END IF;

  INSERT INTO public.profiles (id, full_name, email)
  VALUES (_user_id, COALESCE(NULLIF(_full_name,''),'New User'), _email)
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(NULLIF(EXCLUDED.full_name,''), public.profiles.full_name),
    email = COALESCE(EXCLUDED.email, public.profiles.email);

  SELECT role INTO _role FROM public.user_roles WHERE user_id = _user_id LIMIT 1;
  IF _role IS NOT NULL THEN RETURN _role; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_roles) THEN
    _role := 'super_admin';
  ELSE
    _role := 'teacher';
  END IF;
  INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role)
  ON CONFLICT DO NOTHING;
  RETURN _role;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.bootstrap_user(uuid, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.bootstrap_user(uuid, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.bootstrap_user(uuid, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_user(uuid, text, text) TO service_role;
