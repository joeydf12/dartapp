-- AI-coach: teller per gebruiker per dag (alleen de edge function 'coach' roept dit aan,
-- met de service-rol). Controleert ook of de sessie geldig is.
create table if not exists dartapp.ai_usage (
  user_id uuid not null references dartapp.users(id) on delete cascade,
  day date not null default (now() at time zone 'Europe/Amsterdam')::date,
  n int not null default 0,
  primary key (user_id, day)
);
alter table dartapp.ai_usage enable row level security;
revoke all on dartapp.ai_usage from public, anon, authenticated;

create or replace function public.dartapp_ai_tick(p_token text, p_limit int default 30) returns int
language plpgsql security definer set search_path = dartapp, extensions, pg_temp as $$
declare u uuid := dartapp.auth_user(p_token); c int;
begin
  insert into dartapp.ai_usage (user_id, day, n) values (u, (now() at time zone 'Europe/Amsterdam')::date, 1)
  on conflict (user_id, day) do update set n = dartapp.ai_usage.n + 1
  returning n into c;
  if c > p_limit then raise exception 'Je hebt vandaag de coach al % keer gevraagd. Morgen weer.', p_limit using errcode = 'P0001'; end if;
  return c;
end $$;
revoke all on function public.dartapp_ai_tick(text, int) from public, anon, authenticated;
grant execute on function public.dartapp_ai_tick(text, int) to service_role;
