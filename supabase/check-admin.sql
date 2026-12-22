-- Read-only: shows whether an account can sign in and what role it has.
-- Run in the Supabase SQL Editor. Changes nothing.

select
  u.email,
  u.created_at::date                         as account_created,
  u.email_confirmed_at is not null           as email_confirmed,
  u.last_sign_in_at                          as last_sign_in,
  u.banned_until                             as banned_until,
  p.role                                     as portal_role,
  (select count(*) from auth.mfa_factors f
    where f.user_id = u.id and f.status = 'verified') as two_factor_devices
from auth.users u
left join public.profiles p on p.id = u.id
where lower(u.email) = lower('ryanbyrone47@gmail.com');

-- No row returned  = the account does not exist in this project yet.
-- email_confirmed false = run promote-first-admin.sql (it confirms and makes you admin).
-- portal_role not 'admin' = run promote-first-admin.sql.
