ALTER TABLE public.fee_structure_items
  ADD COLUMN IF NOT EXISTS extension_limit_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_interest_rate numeric(7,3) NOT NULL DEFAULT 0;

ALTER TABLE public.fee_assignments
  ADD COLUMN IF NOT EXISTS original_due_date date,
  ADD COLUMN IF NOT EXISTS extension_limit_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_interest_rate numeric(7,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_interest_amount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS corrected_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS corrected_by uuid,
  ADD COLUMN IF NOT EXISTS correction_reason text;

UPDATE public.fee_assignments
SET original_due_date = due_date
WHERE original_due_date IS NULL;

CREATE OR REPLACE FUNCTION public.validate_fee_assignment_dates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.original_due_date IS NULL THEN
    NEW.original_due_date := NEW.due_date;
  END IF;

  IF NEW.extension_limit_days < 0 OR NEW.extension_limit_days > 366 THEN
    RAISE EXCEPTION 'Extension limit must be between 0 and 366 days';
  END IF;

  IF NEW.late_interest_rate < 0 OR NEW.late_interest_rate > 100 THEN
    RAISE EXCEPTION 'Late interest rate must be between 0 and 100 percent';
  END IF;

  IF NEW.due_date < NEW.original_due_date THEN
    RAISE EXCEPTION 'Due date cannot be earlier than the original due date';
  END IF;

  IF NEW.due_date > (NEW.original_due_date + NEW.extension_limit_days) THEN
    RAISE EXCEPTION 'Due date exceeds the permitted extension limit';
  END IF;

  IF NEW.correction_reason IS NOT NULL AND length(trim(NEW.correction_reason)) > 500 THEN
    RAISE EXCEPTION 'Correction reason cannot exceed 500 characters';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS validate_fee_assignment_dates ON public.fee_assignments;
CREATE TRIGGER validate_fee_assignment_dates
BEFORE INSERT OR UPDATE OF due_date, original_due_date, extension_limit_days, late_interest_rate, correction_reason
ON public.fee_assignments
FOR EACH ROW
EXECUTE FUNCTION public.validate_fee_assignment_dates();

CREATE OR REPLACE FUNCTION public.apply_fee_late_interest()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _paid_on date;
  _due_date date;
  _rate numeric;
  _days_late integer;
  _periods integer;
  _interest numeric;
BEGIN
  SELECT paid_on INTO _paid_on FROM public.fee_payments WHERE id = NEW.payment_id;
  SELECT due_date, late_interest_rate INTO _due_date, _rate
  FROM public.fee_assignments
  WHERE id = NEW.assignment_id
  FOR UPDATE;

  IF _paid_on IS NULL OR _due_date IS NULL OR _rate IS NULL OR _rate <= 0 OR _paid_on <= _due_date THEN
    RETURN NEW;
  END IF;

  _days_late := _paid_on - _due_date;
  _periods := GREATEST(1, CEIL(_days_late / 30.0)::integer);
  _interest := ROUND((NEW.amount * _rate * _periods) / 100, 2);

  IF _interest > 0 THEN
    UPDATE public.fee_assignments
    SET late_interest_amount = late_interest_amount + _interest,
        late_fee = late_fee + _interest
    WHERE id = NEW.assignment_id;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS apply_fee_late_interest ON public.payment_allocations;
CREATE TRIGGER apply_fee_late_interest
AFTER INSERT ON public.payment_allocations
FOR EACH ROW
EXECUTE FUNCTION public.apply_fee_late_interest();

GRANT EXECUTE ON FUNCTION public.validate_fee_assignment_dates() TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_fee_late_interest() TO authenticated;
