-- 004_razorpay_reminders.sql — reminders delivered as Razorpay Payment Links.
alter table reminder_log add column if not exists payment_link_id text;
alter table reminder_log add column if not exists payment_link_url text;
alter table reminder_log add column if not exists paid_at timestamptz;
create index if not exists reminder_log_link_idx on reminder_log(payment_link_id);

-- A payment link can receive several (partial) payments, so rows are keyed by Razorpay payment id.
alter table online_payments add column if not exists payment_link_id text;

insert into reminder_templates(name, channel, body)
select 'Fee due (SMS link)','sms',
  'Fee of ₹{{balance}} for {{student}} is pending (oldest due {{due_date}}). – {{school}}'
where not exists (select 1 from reminder_templates where name='Fee due (SMS link)');
insert into reminder_templates(name, channel, body)
select 'Fee due (email link)','email',
  'Dear {{parent}}, fee of ₹{{balance}} for {{student}} is pending (oldest due {{due_date}}). You can pay online using the link. – {{school}}'
where not exists (select 1 from reminder_templates where name='Fee due (email link)');
