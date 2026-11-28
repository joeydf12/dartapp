-- ════════════════════════════════════════════════════════════════════════════
-- Dart-app: online X01 tegen een andere speler (met een code van 6 tekens).
--  * Alleen nieuw: tabel dartapp.online_matches en functies public.dartapp_online_*.
--  * Raakt geen bestaande tabel of data aan.
--  * De wedstrijd zelf is een lijst beurten (inputs); beide apps spelen die af met
--    dezelfde spelregels. Schrijven gaat met een versienummer, zodat twee
--    telefoons elkaar nooit overschrijven.
--  * Na afloop bewaart elke speler het spel gewoon in zijn eigen geschiedenis.
-- ════════════════════════════════════════════════════════════════════════════

create table if not exists dartapp.online_matches (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  host       uuid not null references dartapp.users(id) on delete cascade,
  guest      uuid references dartapp.users(id) on delete cascade,
  config     jsonb not null default '{}',
  inputs     jsonb not null default '[]',
  version    integer not null default 0,
  status     text not null default 'waiting' check (status in ('waiting','playing','finished','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists online_matches_host on dartapp.online_matches (host);
create index if not exists online_matches_guest on dartapp.online_matches (guest);
alter table dartapp.online_matches enable row level security;
revoke all on dartapp.online_matches from public, anon, authenticated;

-- Wedstrijd als json voor de app (alleen voor de twee spelers).
create or replace function dartapp.online_json(m dartapp.online_matches, u uuid) returns jsonb
language sql security definer set search_path = dartapp, extensions, pg_temp as $$
  select jsonb_build_object(
    'id', m.id, 'code', m.code, 'config', m.config, 'inputs', m.inputs, 'version', m.version, 'status', m.status,
    'isHost', m.host = u,
    'hostName', (select display_name from dartapp.users where id = m.host),
    'guestName', (select display_name from dartapp.users where id = m.guest),
    'updatedAt', m.updated_at)
$$;

create or replace function dartapp.online_get(p_token text, p_id uuid) returns dartapp.online_matches
language plpgsql security definer set search_path = dartapp, extensions, pg_temp as $$
declare u uuid := dartapp.auth_user(p_token); m dartapp.online_matches;
begin
  select * into m from dartapp.online_matches where id = p_id;
  if not found or (m.host <> u and m.guest is distinct from u) then raise exception 'Wedstrijd niet gevonden.'; end if;
  return m;
end $$;

-- Nieuwe wedstrijd: geeft id en code terug.
create or replace function public.dartapp_online_create(p_token text, p_config jsonb) returns jsonb
language plpgsql security definer set search_path = dartapp, extensions, pg_temp as $$
declare u uuid := dartapp.auth_user(p_token); c text; m dartapp.online_matches; tries int := 0;
begin
  -- Opruimen: oude, nooit gestarte of lang stilliggende wedstrijden.
  delete from dartapp.online_matches where (status = 'waiting' and created_at < now() - interval '1 day') or updated_at < now() - interval '14 days';
  if (select count(*) from dartapp.online_matches where host = u and status = 'waiting') >= 5 then raise exception 'Je hebt al 5 open uitnodigingen.'; end if;
  loop
    c := upper(substr(translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=O0I1L', ''), 1, 6));
    exit when length(c) = 6 and not exists (select 1 from dartapp.online_matches where code = c);
    tries := tries + 1; if tries > 20 then raise exception 'Kon geen code maken, probeer opnieuw.'; end if;
  end loop;
  insert into dartapp.online_matches (code, host, config) values (c, u, coalesce(p_config, '{}')) returning * into m;
  return dartapp.online_json(m, u);
end $$;

-- Meedoen met een code.
create or replace function public.dartapp_online_join(p_token text, p_code text) returns jsonb
language plpgsql security definer set search_path = dartapp, extensions, pg_temp as $$
declare u uuid := dartapp.auth_user(p_token); m dartapp.online_matches;
begin
  select * into m from dartapp.online_matches where code = upper(trim(p_code)) for update;
  if not found or m.status = 'cancelled' then raise exception 'Geen wedstrijd met deze code.'; end if;
  if m.host = u then raise exception 'Dit is je eigen uitnodiging. Laat je tegenstander de code invullen.'; end if;
  if m.guest is not null and m.guest <> u then raise exception 'Deze wedstrijd is al vol.'; end if;
  if m.guest is null then
    update dartapp.online_matches set guest = u, status = 'playing', version = version + 1, updated_at = now() where id = m.id returning * into m;
  end if;
  return dartapp.online_json(m, u);
end $$;

-- Stand ophalen (de app vraagt dit om de paar seconden op).
create or replace function public.dartapp_online_state(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = dartapp, extensions, pg_temp as $$
declare m dartapp.online_matches := dartapp.online_get(p_token, p_id);
begin
  return dartapp.online_json(m, dartapp.auth_user(p_token));
end $$;

-- Beurten opslaan. Alleen als p_version nog de huidige versie is; anders een conflict
-- (de app haalt dan eerst de nieuwe stand op).
create or replace function public.dartapp_online_move(p_token text, p_id uuid, p_version integer, p_inputs jsonb, p_finished boolean default false) returns jsonb
language plpgsql security definer set search_path = dartapp, extensions, pg_temp as $$
declare u uuid := dartapp.auth_user(p_token); m dartapp.online_matches := dartapp.online_get(p_token, p_id);
begin
  if m.status not in ('playing', 'finished') then raise exception 'De wedstrijd is niet bezig.'; end if;
  if jsonb_typeof(p_inputs) <> 'array' or jsonb_array_length(p_inputs) > 2000 then raise exception 'Ongeldige beurten.'; end if;
  update dartapp.online_matches
     set inputs = p_inputs, version = version + 1, updated_at = now(),
         status = case when p_finished then 'finished' else 'playing' end
   where id = p_id and version = p_version
  returning * into m;
  if not found then raise exception 'conflict' using errcode = 'P0001', hint = 'version'; end if;
  return dartapp.online_json(m, u);
end $$;

-- Stoppen / uitnodiging intrekken.
create or replace function public.dartapp_online_leave(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = dartapp, extensions, pg_temp as $$
declare m dartapp.online_matches := dartapp.online_get(p_token, p_id);
begin
  update dartapp.online_matches set status = case when status = 'finished' then 'finished' else 'cancelled' end, version = version + 1, updated_at = now() where id = m.id;
end $$;

revoke all on function dartapp.online_json(dartapp.online_matches, uuid), dartapp.online_get(text, uuid) from public, anon, authenticated;
do $$ declare f record; begin
  for f in select oid::regprocedure as sig from pg_proc where pronamespace = 'public'::regnamespace and proname like 'dartapp\_online\_%' loop
    execute format('revoke all on function %s from public', f.sig);
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;
end $$;
