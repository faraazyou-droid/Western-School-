-- 003_admin_tools.sql — lets finance staff (not only super_admin) link parents to students.
drop policy if exists "guardian admin" on guardian_students;
create policy "guardian finance" on guardian_students for all
  using (is_finance(auth.uid())) with check (is_finance(auth.uid()));
-- Staff can look up parent logins by email when linking.
drop policy if exists "own profile" on profiles;
create policy "own profile" on profiles for select using (id = auth.uid() or is_staff(auth.uid()));
