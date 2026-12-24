-- Brickbound database. Safe to run again at any time: it updates functions and keeps data.
--
-- Tables live in the private schema "bb", which the API does not expose. The browser can only call
-- the bb_* functions at the bottom, and every one of them checks who is calling.

create schema if not exists bb;
revoke all on schema bb from public;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ------------------------------------------------------------------ tables
create table if not exists bb.config (id int primary key default 1 check (id = 1), signups boolean not null default true);
insert into bb.config default values on conflict do nothing;

create table if not exists bb.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  bio text not null default '' check (length(bio) <= 500),
  avatar jsonb,
  outfits jsonb not null default '[]',
  settings jsonb not null default '{}',
  privacy jsonb not null default '{"dm":"everyone","invite":"everyone","join":"everyone"}',
  coins int not null default 50 check (coins >= 0),
  admin boolean not null default false,
  banned boolean not null default false,
  created timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  playing uuid,
  coin_at timestamptz not null default now(),
  coin_day date, coin_today int not null default 0, bonus_today int not null default 0,
  minutes int not null default 0
);
create unique index if not exists profiles_name on bb.profiles (lower(username));

create table if not exists bb.games (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references bb.profiles on delete cascade,
  name text not null check (length(name) between 3 and 50),
  description text not null default '' check (length(description) <= 2000),
  tags text[] not null default '{}',
  visibility text not null default 'public' check (visibility in ('public','friends','private')),
  build text not null default 'invited' check (build in ('everyone','friends','invited')),
  remixable boolean not null default true,
  rules jsonb not null default '{}',
  featured boolean not null default false,
  remixed_from uuid references bb.games on delete set null,
  thumb text, thumb_rev int not null default 0, thumb_auto boolean not null default true,
  created timestamptz not null default now(), updated timestamptz not null default now(),
  plays int not null default 0
);
create index if not exists games_owner on bb.games (owner);
create table if not exists bb.members (
  game uuid references bb.games on delete cascade, member uuid references bb.profiles on delete cascade,
  role text not null check (role in ('coowner','builder','guest','banned')), primary key (game, member)
);
create table if not exists bb.versions (
  id bigint generated always as identity primary key, game uuid not null references bb.games on delete cascade,
  author uuid references bb.profiles on delete set null, created timestamptz not null default now(), updated timestamptz not null default now(),
  note text not null default '', auto boolean not null default true, data bytea not null
);
create index if not exists versions_game on bb.versions (game, id desc);
create table if not exists bb.rooms (
  game uuid primary key references bb.games on delete cascade,
  host uuid, peer text, token uuid, expires timestamptz not null default now(), epoch int not null default 0
);
create table if not exists bb.tickets (
  token uuid primary key default gen_random_uuid(), game uuid not null references bb.games on delete cascade,
  who uuid not null references bb.profiles on delete cascade, created timestamptz not null default now()
);
-- The admin can bring a pretend second player into a game to test it: the role that player has.
alter table bb.tickets add column if not exists guest text check (guest in ('coowner','builder','visitor'));
create table if not exists bb.plays (
  id bigint generated always as identity primary key, game uuid not null references bb.games on delete cascade,
  who uuid not null references bb.profiles on delete cascade, at timestamptz not null default now()
);
create index if not exists plays_game on bb.plays (game, at desc);
create index if not exists plays_who on bb.plays (who, at desc);
create table if not exists bb.reviews (
  game uuid references bb.games on delete cascade, who uuid references bb.profiles on delete cascade,
  stars int not null check (stars between 1 and 5), body text not null default '' check (length(body) <= 1000),
  created timestamptz not null default now(), edited timestamptz, primary key (game, who)
);
create table if not exists bb.reactions (
  game uuid references bb.games on delete cascade, who uuid references bb.profiles on delete cascade,
  kind text check (kind in ('like','favorite')), at timestamptz not null default now(), primary key (game, who, kind)
);
create table if not exists bb.friends (
  a uuid references bb.profiles on delete cascade, b uuid references bb.profiles on delete cascade,
  accepted boolean not null default false, at timestamptz not null default now(), primary key (a, b), check (a <> b)
); -- a asked b
create table if not exists bb.blocks (
  who uuid references bb.profiles on delete cascade, target uuid references bb.profiles on delete cascade, primary key (who, target)
);
create table if not exists bb.messages (
  id bigint generated always as identity primary key, sender uuid not null references bb.profiles on delete cascade,
  recipient uuid references bb.profiles on delete cascade, -- null means the lobby
  body text not null check (length(body) between 1 and 500), game uuid references bb.games on delete set null,
  at timestamptz not null default now(), read boolean not null default false
);
create index if not exists messages_pair on bb.messages (recipient, sender, id desc);
create table if not exists bb.prefabs (
  id uuid primary key default gen_random_uuid(), owner uuid not null references bb.profiles on delete cascade,
  name text not null check (length(name) between 1 and 40), visibility text not null default 'private' check (visibility in ('private','friends','public')),
  size int[] not null, thumb text, data bytea not null, created timestamptz not null default now()
);
create table if not exists bb.catalog (id text primary key, price int not null check (price >= 0));
create table if not exists bb.owned (who uuid references bb.profiles on delete cascade, item text references bb.catalog, primary key (who, item));
create table if not exists bb.ledger (
  id bigint generated always as identity primary key, who uuid not null references bb.profiles on delete cascade,
  amount int not null, reason text not null, at timestamptz not null default now()
);
-- What was said in each game, whispers aside. The newest 400 lines are kept.
create table if not exists bb.logs (game uuid primary key references bb.games on delete cascade, data jsonb not null default '[]', updated timestamptz not null default now());
-- Ideas and bug reports for the admin.
create table if not exists bb.feedback (
  id bigint generated always as identity primary key, who uuid references bb.profiles on delete set null, name text not null,
  kind text not null check (kind in ('idea','bug','other')), body text not null check (length(body) between 1 and 2000), info jsonb not null default '{}',
  game uuid references bb.games on delete set null, archived boolean not null default false, created timestamptz not null default now()
);
-- Flag drawings, small block models, shells and guns that players keep and share between games.
create table if not exists bb.designs (
  id uuid primary key default gen_random_uuid(), owner uuid not null references bb.profiles on delete cascade, kind text not null check (kind in ('flag','bits','shell','gun')),
  name text not null check (length(name) between 1 and 40), visibility text not null default 'private' check (visibility in ('private','friends','public')),
  data jsonb not null, created timestamptz not null default now()
);
alter table bb.designs drop constraint if exists designs_kind_check;
alter table bb.designs add constraint designs_kind_check check (kind in ('flag','bits','shell','gun'));
create index if not exists designs_kind on bb.designs (kind, visibility, created desc);
-- What the admin rewrote on the Changelog page, by version. Everything else on that page comes with the site itself.
create table if not exists bb.changelog (key text primary key check (length(key) between 1 and 80), data jsonb not null, updated timestamptz not null default now());
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'bb' loop
    execute format('alter table bb.%I enable row level security', t);
  end loop;
end $$;

-- ------------------------------------------------------------------ helpers
create or replace function bb.fail(msg text) returns void language plpgsql as $$ begin raise exception '%', msg using errcode = 'P0001'; end $$;

create or replace function bb.me() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); b boolean;
begin
  select banned into b from bb.profiles where id = u;
  if b is null then perform bb.fail('Please sign in'); end if;
  if b then perform bb.fail('This account is banned'); end if;
  return u;
end $$;
create or replace function bb.admin() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin
  if not (select admin from bb.profiles where id = u) then perform bb.fail('Admins only'); end if;
  return u;
end $$;
create or replace function bb.uid_of(name text) returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid;
begin
  select id into u from bb.profiles where lower(username) = lower(name);
  if u is null then perform bb.fail('No player called ' || left(name, 20)); end if;
  return u;
end $$;
create or replace function bb.is_friend(x uuid, y uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select 1 from bb.friends where accepted and ((a = x and b = y) or (a = y and b = x))) $$;
create or replace function bb.is_blocked(x uuid, y uuid) returns boolean language sql stable set search_path = '' as
$$ select exists (select 1 from bb.blocks where (who = x and target = y) or (who = y and target = x)) $$;

-- owner, coowner, builder, visitor, or null when the player may not enter
create or replace function bb.role(g bb.games, u uuid) returns text language plpgsql stable set search_path = '' as $$
declare m text; adm boolean;
begin
  if g.owner = u then return 'owner'; end if;
  select role into m from bb.members where game = g.id and member = u;
  if m = 'banned' then return null; end if;
  if m in ('coowner','builder') then return m; end if;
  select admin into adm from bb.profiles where id = u;
  if m is null and not coalesce(adm, false) then
    if g.visibility = 'private' then return null; end if;
    if g.visibility = 'friends' and not bb.is_friend(g.owner, u) then return null; end if;
  end if;
  if g.build = 'everyone' or (g.build = 'friends' and bb.is_friend(g.owner, u)) then return 'builder'; end if;
  return 'visitor';
end $$;
/** May this game be shown to this player in lists? The admin can enter every game, but private ones stay out of the admin's lists too (they are on the Admin page). */
create or replace function bb.listed(g bb.games, u uuid) returns boolean language sql stable set search_path = '' as $$
  select g.owner = u or case (select role from bb.members where game = g.id and member = u) when 'banned' then false when 'coowner' then true when 'builder' then true
    else g.visibility = 'public' or (g.visibility = 'friends' and bb.is_friend(g.owner, u)) end $$;
create or replace function bb.game(p uuid) returns bb.games language plpgsql stable set search_path = '' as $$
declare g bb.games;
begin
  select * into g from bb.games where id = p;
  if g.id is null then perform bb.fail('That game no longer exists'); end if;
  return g;
end $$;
create or replace function bb.need(p uuid, u uuid, roles text[]) returns bb.games language plpgsql stable set search_path = '' as $$
declare g bb.games := bb.game(p); r text := bb.role(g, u);
begin
  if r is null or not r = any(roles) then perform bb.fail('You do not have permission to do that here'); end if;
  return g;
end $$;
create or replace function bb.online(p uuid) returns int language sql stable set search_path = '' as
$$ select count(*)::int from bb.profiles where playing = p and last_seen > now() - interval '100 seconds' $$;

create or replace function bb.card(g bb.games, u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', g.id, 'name', g.name, 'owner', o.username, 'tags', g.tags, 'visibility', g.visibility, 'build', g.build,
    'featured', g.featured, 'thumb_rev', g.thumb_rev, 'plays', g.plays, 'online', bb.online(g.id), 'created', g.created, 'updated', g.updated,
    'stars', (select round(avg(stars), 2) from bb.reviews where game = g.id and who <> g.owner), 'reviews', (select count(*) from bb.reviews where game = g.id and who <> g.owner),
    'likes', (select count(*) from bb.reactions where game = g.id and kind = 'like'),
    'favorites', (select count(*) from bb.reactions where game = g.id and kind = 'favorite'),
    'liked', exists (select 1 from bb.reactions where game = g.id and kind = 'like' and who = u),
    'favorited', exists (select 1 from bb.reactions where game = g.id and kind = 'favorite' and who = u),
    'role', bb.role(g, u),
    'friends', coalesce((select jsonb_agg(p.username) from bb.profiles p where p.playing = g.id and p.last_seen > now() - interval '100 seconds' and p.id <> u and bb.is_friend(p.id, u)), '[]'),
    'remix', (select jsonb_build_object('id', r.id, 'name', r.name, 'owner', ro.username) from bb.games r join bb.profiles ro on ro.id = r.owner where r.id = g.remixed_from))
  from bb.profiles o where o.id = g.owner
$$;
create or replace function bb.clean_tags(t text[]) returns text[] language sql immutable set search_path = '' as
$$ select coalesce(array_agg(x), '{}') from (select distinct lower(left(regexp_replace(trim(v), '[^A-Za-z0-9 &-]', '', 'g'), 20)) x from unnest(t) v limit 5) q where x <> '' $$;
create or replace function bb.pay(u uuid, n int, why text) returns void language sql set search_path = '' as $$
  update bb.profiles set coins = coins + n where id = u;
  insert into bb.ledger (who, amount, reason) values (u, n, why);
$$;
create or replace function bb.person(p bb.profiles, u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('username', p.username, 'avatar', p.avatar, 'online', p.last_seen > now() - interval '100 seconds', 'last_seen', p.last_seen,
    'playing', (select jsonb_build_object('id', g.id, 'name', g.name) from bb.games g where g.id = p.playing and p.last_seen > now() - interval '100 seconds'
      and bb.listed(g, u) and (p.id = u or p.privacy->>'join' = 'everyone' or (p.privacy->>'join' = 'friends' and bb.is_friend(p.id, u)))))
$$;

-- ------------------------------------------------------------------ sign-up
create or replace function bb.on_signup() returns trigger language plpgsql security definer set search_path = '' as $$
declare n text := new.raw_user_meta_data->>'username';
begin
  if not (select signups from bb.config) then raise exception 'Sign-ups are closed'; end if;
  if n is null or n !~ '^[A-Za-z0-9_]{3,20}$' or lower(n) <> split_part(lower(new.email), '@', 1) then raise exception 'Invalid username'; end if;
  insert into bb.profiles (id, username) values (new.id, n);
  insert into bb.ledger (who, amount, reason) values (new.id, 50, 'Welcome gift');
  return new;
end $$;
drop trigger if exists brickbound_signup on auth.users;
create trigger brickbound_signup after insert on auth.users for each row execute function bb.on_signup();

/** Run once from the SQL editor: select bb.make_admin('YourName'); */
create or replace function bb.make_admin(name text) returns text language plpgsql set search_path = '' as $$
begin update bb.profiles set admin = true where id = bb.uid_of(name); return name || ' is now the admin'; end $$;

-- ================================================================== API
create or replace function public.bb_username_free(name text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('free', not exists (select 1 from bb.profiles where lower(username) = lower(name)), 'open', (select signups from bb.config)) $$;

create or replace function public.bb_me() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin
  return (select jsonb_build_object('id', p.id, 'username', p.username, 'bio', p.bio, 'avatar', p.avatar, 'outfits', p.outfits, 'settings', p.settings, 'privacy', p.privacy, 'coins', p.coins, 'admin', p.admin,
    'owned', coalesce((select jsonb_agg(item) from bb.owned where who = u), '[]')) from bb.profiles p where p.id = u);
end $$;
create or replace function public.bb_save_profile(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); bad text;
begin
  if length(p::text) > 60000 then perform bb.fail('Too much data'); end if;
  if p ? 'avatar' then
    select v into bad from jsonb_each_text(p->'avatar'->'parts') e(k, v) join bb.catalog c on c.id = v
      where c.price > 0 and not exists (select 1 from bb.owned where who = u and item = v) limit 1;
    if bad is not null then perform bb.fail('You do not own one of those items'); end if;
  end if;
  update bb.profiles set avatar = coalesce(p->'avatar', avatar), outfits = coalesce(p->'outfits', outfits), settings = coalesce(p->'settings', settings),
    privacy = coalesce(p->'privacy', privacy), bio = coalesce(left(p->>'bio', 500), bio) where id = u;
  return public.bb_me();
end $$;
create or replace function public.bb_buy(p_item text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); cost int; have int;
begin
  select price into cost from bb.catalog where id = p_item;
  if cost is null then perform bb.fail('No such item'); end if;
  select coins into have from bb.profiles where id = u for update;
  if exists (select 1 from bb.owned where who = u and item = p_item) then perform bb.fail('You already own that'); end if;
  if have < cost then perform bb.fail('Not enough Brickcoins'); end if;
  insert into bb.owned values (u, p_item);
  perform bb.pay(u, -cost, 'Bought ' || p_item);
  return public.bb_me();
end $$;

-- Heartbeat, about once a minute: presence, play-time coins and notification counts.
create or replace function public.bb_pulse(p_game uuid default null, p_active boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); p bb.profiles; own uuid; earned int := 0; today date := (now() at time zone 'utc')::date;
begin
  select * into p from bb.profiles where id = u for update;
  if p.coin_day is distinct from today then
    p.coin_day := today; p.coin_today := 0; p.bonus_today := 0;
    update bb.profiles set coin_day = today, coin_today = 0, bonus_today = 0 where id = u;
  end if;
  if p_game is not null and bb.role(bb.game(p_game), u) is null then p_game := null; end if;
  if p_game is not null and p_active and p.playing = p_game and now() - p.coin_at >= interval '55 seconds' then
    if p.coin_today = 0 then earned := 25; perform bb.pay(u, 25, 'Daily bonus'); end if;
    if p.coin_today < 120 then
      earned := earned + 1;
      update bb.profiles set coins = coins + 1, coin_today = coin_today + 1 where id = u;
      select owner into own from bb.games where id = p_game;
      if own <> u and (p.coin_today + 1) % 5 = 0 then
        update bb.profiles set coin_today = case when coin_day is distinct from today then 0 else coin_today end,
          bonus_today = case when coin_day is distinct from today then 1 else bonus_today + 1 end, coin_day = today, coins = coins + 1
          where id = own and (coin_day is distinct from today or bonus_today < 60);
      end if;
    end if;
    update bb.profiles set coin_at = now(), minutes = minutes + 1 where id = u;
  elsif p.playing is distinct from p_game then update bb.profiles set coin_at = now() where id = u;
  end if;
  update bb.profiles set last_seen = now(), playing = p_game where id = u;
  return jsonb_build_object('earned', earned, 'coins', (select coins from bb.profiles where id = u),
    'requests', (select count(*) from bb.friends where b = u and not accepted),
    'unread', (select count(*) from bb.messages where recipient = u and not read),
    'feedback', case when p.admin then (select count(*) from bb.feedback where not archived) else 0 end);
end $$;

-- ------------------------------------------------------------------ games
create or replace function public.bb_games(p_q text default '', p_tag text default '', p_sort text default 'popular', p_limit int default 24, p_offset int default 0, p_owner text default null, p_only text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me(); w text := '%' || replace(replace(lower(trim(p_q)), '%', ''), '_', '\_') || '%';
begin
  return (select coalesce(jsonb_agg(bb.card(g, u) order by rn), '[]') from (
    select g, row_number() over (order by
      case p_sort when 'top' then (select (coalesce(sum(stars), 0) + 3.5 * 4) / (count(*) + 4) from bb.reviews where game = g.id and who <> g.owner)
        when 'online' then bb.online(g.id) when 'plays' then g.plays
        when 'recent' then (select extract(epoch from max(at)) from bb.plays where game = g.id and who = u)
        when 'new' then extract(epoch from g.created) when 'updated' then extract(epoch from g.updated)
        when 'friends' then (select count(*) from bb.profiles x where x.playing = g.id and x.last_seen > now() - interval '100 seconds' and bb.is_friend(x.id, u))
        else bb.online(g.id) * 20 + (select count(distinct (who, at::date)) from bb.plays where game = g.id and at > now() - interval '14 days') * 2 + (select count(*) from bb.reactions where game = g.id) end desc nulls last,
      g.updated desc) rn
    from bb.games g join bb.profiles o on o.id = g.owner
    where bb.listed(g, u)
      and (g.visibility = 'public' or p_only is not null or p_owner is not null or p_sort in ('recent','friends') or g.owner = u or bb.is_friend(g.owner, u) or exists (select 1 from bb.members where game = g.id and member = u))
      and (p_q = '' or lower(g.name) like w or lower(o.username) like w or lower(g.description) like w or exists (select 1 from unnest(g.tags) t where t like w))
      and (p_tag = '' or lower(p_tag) = any(g.tags))
      and (p_owner is null or lower(o.username) = lower(p_owner))
      and (p_only is null or (p_only = 'featured' and g.featured) or (p_only = 'favorites' and exists (select 1 from bb.reactions where game = g.id and who = u and kind = 'favorite'))
        or (p_only = 'mine' and (g.owner = u or exists (select 1 from bb.members where game = g.id and member = u and role in ('coowner','builder')))))
      and (p_sort <> 'recent' or exists (select 1 from bb.plays where game = g.id and who = u))
      and (p_sort <> 'friends' or exists (select 1 from bb.profiles x where x.playing = g.id and x.last_seen > now() - interval '100 seconds' and bb.is_friend(x.id, u)))
    order by rn limit least(p_limit, 60) offset p_offset) q);
end $$;
create or replace function public.bb_tags() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform bb.me(); return (select coalesce(jsonb_agg(t order by n desc, t), '[]') from (select t, count(*) n from bb.games, unnest(tags) t where visibility = 'public' group by t order by n desc limit 24) q); end $$;

create or replace function public.bb_game(p_game uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.game(p_game); r text := bb.role(g, u);
begin
  if r is null then perform bb.fail('This game is private'); end if;
  return bb.card(g, u) || jsonb_build_object('description', g.description, 'rules', g.rules, 'remixable', g.remixable,
    'breakdown', (select jsonb_agg((select count(*) from bb.reviews where game = g.id and stars = s and who <> g.owner) order by s) from generate_series(1, 5) s),
    'myreview', (select jsonb_build_object('stars', stars, 'body', body) from bb.reviews where game = g.id and who = u),
    'played', exists (select 1 from bb.plays where game = g.id and who = u),
    'remixes', (select count(*) from bb.games where remixed_from = g.id),
    'players', coalesce((select jsonb_agg(p.username) from bb.profiles p where p.playing = g.id and p.last_seen > now() - interval '100 seconds'), '[]'),
    'members', case when r in ('owner','coowner') then coalesce((select jsonb_agg(jsonb_build_object('username', p.username, 'role', m.role) order by m.role, p.username) from bb.members m join bb.profiles p on p.id = m.member where m.game = g.id), '[]') else '[]' end);
end $$;
create or replace function public.bb_create_game(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); n uuid;
begin
  if (select count(*) from bb.games where owner = u) >= 50 then perform bb.fail('You have reached the limit of 50 games'); end if;
  if length((p->'rules')::text) > 8000 then perform bb.fail('Too much data'); end if;
  if length(trim(coalesce(p->>'name', ''))) not between 3 and 50 then perform bb.fail('Names need 3 to 50 characters'); end if;
  insert into bb.games (owner, name, description, tags, visibility, build, remixable, rules) values (u, trim(p->>'name'), left(coalesce(p->>'description', ''), 2000),
    bb.clean_tags(array(select jsonb_array_elements_text(coalesce(p->'tags', '[]')))), coalesce(p->>'visibility', 'public'), coalesce(p->>'build', 'invited'), coalesce((p->>'remixable')::boolean, true), coalesce(p->'rules', '{}')) returning id into n;
  return public.bb_game(n);
end $$;
create or replace function public.bb_update_game(p_game uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.need(p_game, u, '{owner,coowner}');
begin
  if length((p->'rules')::text) > 8000 then perform bb.fail('Too much data'); end if;
  if p ? 'name' and length(trim(p->>'name')) not between 3 and 50 then perform bb.fail('Names need 3 to 50 characters'); end if;
  if g.owner <> u and (p ? 'visibility' or p ? 'remixable') then p := p - 'visibility' - 'remixable'; end if;
  update bb.games set name = coalesce(trim(p->>'name'), name), description = coalesce(left(p->>'description', 2000), description),
    tags = case when p ? 'tags' then bb.clean_tags(array(select jsonb_array_elements_text(p->'tags'))) else tags end,
    visibility = coalesce(p->>'visibility', visibility), build = coalesce(p->>'build', build), remixable = coalesce((p->>'remixable')::boolean, remixable),
    -- The kind of world is settled when it is created: changing it later would scramble what was built.
    rules = rules || (coalesce(p->'rules', '{}') - 'world'), updated = now() where id = p_game;
  return public.bb_game(p_game);
end $$;
create or replace function public.bb_delete_game(p_game uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform bb.need(p_game, bb.me(), '{owner}'); delete from bb.games where id = p_game; end $$;
create or replace function public.bb_remix(p_game uuid, p_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.game(p_game); n uuid;
begin
  if bb.role(g, u) is null or not (g.remixable or g.owner = u) then perform bb.fail('Remixing is turned off for this game'); end if;
  n := (public.bb_create_game(jsonb_build_object('name', p_name, 'description', g.description, 'tags', to_jsonb(g.tags), 'visibility', 'private', 'rules', g.rules))->>'id')::uuid;
  update bb.games set remixed_from = g.id, thumb = g.thumb, thumb_rev = 1 where id = n;
  insert into bb.versions (game, author, note, auto, data) select n, u, 'Remixed from ' || g.name, false, data from bb.versions where game = g.id order by id desc limit 1;
  return public.bb_game(n);
end $$;
/** A new game made from an owner's world after it was changed in the browser, such as to another scale. */
create or replace function public.bb_copy_world(p_game uuid, p_name text, p_world jsonb, p_data text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.need(p_game, u, '{owner}'); n uuid; d bytea := decode(p_data, 'base64');
begin
  if length(d) > 12000000 then perform bb.fail('This world is too large to save'); end if;
  n := (public.bb_create_game(jsonb_build_object('name', p_name, 'description', g.description, 'tags', to_jsonb(g.tags), 'visibility', g.visibility, 'build', g.build, 'remixable', g.remixable,
    'rules', (g.rules - 'spawn' - 'waypoints') || p_world))->>'id')::uuid;
  update bb.games set thumb = g.thumb, thumb_rev = case when g.thumb is null then 0 else 1 end where id = n;
  insert into bb.versions (game, author, note, auto, data) values (n, u, left('Converted from ' || g.name, 80), false, d);
  return public.bb_game(n);
end $$;
create or replace function public.bb_thumb(p_game uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.game(p_game);
begin if bb.role(g, u) is null then return null; end if; return g.thumb; end $$;
create or replace function public.bb_set_thumb(p_game uuid, p_data text, p_auto boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare g bb.games := bb.need(p_game, bb.me(), case when p_auto then '{owner,coowner,builder}'::text[] else '{owner,coowner}'::text[] end);
begin
  if p_data !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' or length(p_data) > 400000 then perform bb.fail('That image cannot be used'); end if;
  -- An automatic picture is only ever the first one.
  if p_auto and (g.thumb is not null or not g.thumb_auto) then return; end if;
  update bb.games set thumb = p_data, thumb_rev = thumb_rev + 1, thumb_auto = p_auto where id = p_game;
end $$;
create or replace function public.bb_react(p_game uuid, p_kind text, p_on boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.need(p_game, u, '{owner,coowner,builder,visitor}');
begin
  if p_on then insert into bb.reactions (game, who, kind) values (p_game, u, p_kind) on conflict do nothing;
  else delete from bb.reactions where game = p_game and who = u and kind = p_kind; end if;
  return bb.card(g, u);
end $$;
create or replace function public.bb_review(p_game uuid, p_stars int, p_body text default '') returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.need(p_game, u, '{owner,coowner,builder,visitor}');
begin
  if p_stars is null then delete from bb.reviews where game = p_game and who = u;
  else
    if not exists (select 1 from bb.plays where game = p_game and who = u) then perform bb.fail('Play the game before reviewing it'); end if;
    insert into bb.reviews (game, who, stars, body) values (p_game, u, p_stars, left(trim(p_body), 1000))
      on conflict (game, who) do update set stars = excluded.stars, body = excluded.body, edited = now();
  end if;
  return public.bb_game(p_game);
end $$;
create or replace function public.bb_reviews(p_game uuid, p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.need(p_game, u, '{owner,coowner,builder,visitor}');
begin
  return (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('username', p.username, 'avatar', p.avatar, 'stars', r.stars, 'body', r.body, 'created', r.created, 'edited', r.edited, 'creator', r.who = g.owner) x
    from bb.reviews r join bb.profiles p on p.id = r.who where r.game = p_game order by (r.who = u) desc, coalesce(r.edited, r.created) desc limit 20 offset p_offset) q);
end $$;
create or replace function public.bb_set_member(p_game uuid, p_user text, p_role text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.need(p_game, u, '{owner,coowner}'); t uuid := bb.uid_of(p_user); cur text;
begin
  if t = g.owner then perform bb.fail('The owner''s role cannot change'); end if;
  select role into cur from bb.members where game = p_game and member = t;
  if g.owner <> u and (p_role = 'coowner' or cur = 'coowner') then perform bb.fail('Only the owner can manage co-owners'); end if;
  if p_role is null then delete from bb.members where game = p_game and member = t;
  else insert into bb.members values (p_game, t, p_role) on conflict (game, member) do update set role = excluded.role; end if;
  return public.bb_game(p_game);
end $$;

-- ------------------------------------------------------------------ rooms and saves
/** One atomic step: take a free room, or learn who runs it. An empty name only looks. */
create or replace function public.bb_claim(p_game uuid, p_peer text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); m bb.rooms; t uuid := gen_random_uuid();
begin
  perform bb.need(p_game, u, '{owner,coowner,builder,visitor}');
  insert into bb.rooms (game) values (p_game) on conflict do nothing;
  update bb.rooms set host = u, peer = left(p_peer, 64), token = t, expires = now() + interval '9 seconds', epoch = epoch + 1
    where game = p_game and p_peer <> '' and (token is null or expires < now()) returning * into m;
  if m.token is not null then return jsonb_build_object('host', true, 'token', t, 'epoch', m.epoch); end if;
  select * into m from bb.rooms where game = p_game;
  return jsonb_build_object('host', false, 'peer', m.peer, 'epoch', m.epoch);
end $$;
drop function if exists public.bb_enter(uuid);
drop function if exists public.bb_enter(uuid, text);
/**
 * `p_guest` is the role of a pretend second player. Only the admin can bring one.
 * With `p_peer` the room is asked for as well, and whoever gets it receives the world: one trip instead of three.
 */
create or replace function public.bb_enter(p_game uuid, p_guest text default null, p_peer text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); g bb.games := bb.game(p_game); r text := bb.role(g, u); t uuid; c jsonb;
begin
  if r is null then perform bb.fail(case when exists (select 1 from bb.members where game = p_game and member = u and role = 'banned') then 'You are banned from this game' else 'This game is private' end); end if;
  if p_guest is not null then
    perform bb.admin();
    delete from bb.tickets where who = u and game = p_game and guest is not null;
    insert into bb.tickets (game, who, guest) values (p_game, u, p_guest) returning token into t;
    return jsonb_build_object('ticket', t, 'role', p_guest, 'game', public.bb_game(p_game), 'id', md5(u::text || 'guest')::uuid);
  end if;
  if not exists (select 1 from bb.plays where game = p_game and who = u and at > now() - interval '30 minutes') then
    insert into bb.plays (game, who) values (p_game, u);
    update bb.games set plays = plays + 1 where id = p_game;
  end if;
  update bb.profiles set playing = p_game, last_seen = now(), coin_at = case when playing is distinct from p_game then now() else coin_at end where id = u;
  delete from bb.tickets where created < now() - interval '1 day' or (who = u and game = p_game and guest is null);
  insert into bb.tickets (game, who) values (p_game, u) returning token into t;
  if p_peer is not null then
    c := public.bb_claim(p_game, p_peer);
    if (c->>'host')::boolean then c := c || jsonb_build_object('world', public.bb_load_world(p_game)); end if;
  end if;
  return jsonb_build_object('ticket', t, 'role', r, 'game', public.bb_game(p_game)) || case when c is null then '{}'::jsonb else jsonb_build_object('claim', c) end;
end $$;
create or replace function public.bb_renew(p_game uuid, p_token uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin update bb.rooms set expires = now() + interval '9 seconds' where game = p_game and token = p_token and host = bb.me(); return found; end $$;
create or replace function public.bb_release(p_game uuid, p_token uuid) returns void language plpgsql security definer set search_path = '' as $$
begin update bb.rooms set token = null, peer = null where game = p_game and token = p_token and host = bb.me(); end $$;
create or replace function public.bb_ticket(p_game uuid, p_token uuid, p_ticket uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me(); w uuid; gu text; g bb.games := bb.game(p_game);
begin
  if not exists (select 1 from bb.rooms where game = p_game and token = p_token and host = u) then perform bb.fail('Not the host'); end if;
  select who, guest into w, gu from bb.tickets where token = p_ticket and game = p_game;
  if w is null or bb.role(g, w) is null then return null; end if;
  if gu is not null then return jsonb_build_object('id', md5(w::text || 'guest')::uuid, 'username', 'TestPlayer', 'avatar', null, 'admin', false, 'role', gu, 'guest', true); end if;
  return (select jsonb_build_object('id', p.id, 'username', p.username, 'avatar', p.avatar, 'admin', p.admin, 'role', bb.role(g, w)) from bb.profiles p where p.id = w and not p.banned);
end $$;
create or replace function public.bb_save_world(p_game uuid, p_token uuid, p_data text, p_note text default '', p_release boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); d bytea; v bb.versions;
begin
  perform bb.need(p_game, u, '{owner,coowner,builder}');
  if not exists (select 1 from bb.rooms where game = p_game and token = p_token and host = u) then perform bb.fail('Another player is hosting now'); end if;
  d := decode(p_data, 'base64');
  if length(d) > 12000000 then perform bb.fail('This world is too large to save'); end if;
  select * into v from bb.versions where game = p_game order by id desc limit 1;
  if p_note = '' and v.id is not null and v.auto and v.created > now() - interval '10 minutes' then
    update bb.versions set data = d, updated = now(), author = u where id = v.id;
  else
    insert into bb.versions (game, author, note, auto, data) values (p_game, u, left(p_note, 80), p_note = '', d) returning * into v;
    delete from bb.versions where game = p_game and id not in (select id from bb.versions where game = p_game order by id desc limit 10);
  end if;
  update bb.games set updated = now() where id = p_game;
  if p_release then perform public.bb_release(p_game, p_token); end if;
  return jsonb_build_object('version', v.id);
end $$;
create or replace function public.bb_load_world(p_game uuid) returns text language plpgsql stable security definer set search_path = '' as $$
begin
  perform bb.need(p_game, bb.me(), '{owner,coowner,builder,visitor}');
  return (select translate(encode(data, 'base64'), E'\n', '') from bb.versions where game = p_game order by id desc limit 1);
end $$;
/** The chat log lives beside the world, so copies of a world do not carry it along. */
create or replace function public.bb_log(p_game uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform bb.need(p_game, bb.me(), '{owner,coowner,builder,visitor}');
  return coalesce((select data from bb.logs where game = p_game), '[]');
end $$;
create or replace function public.bb_save_log(p_game uuid, p_token uuid, p_log jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me();
begin
  if not exists (select 1 from bb.rooms where game = p_game and token = p_token and host = u) then perform bb.fail('Another player is hosting now'); end if;
  if jsonb_typeof(p_log) <> 'array' or jsonb_array_length(p_log) > 500 or length(p_log::text) > 300000 then perform bb.fail('Too much data'); end if;
  insert into bb.logs (game, data) values (p_game, p_log) on conflict (game) do update set data = excluded.data, updated = now();
end $$;
create or replace function public.bb_versions(p_game uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform bb.need(p_game, bb.me(), '{owner,coowner}');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'author', p.username, 'created', v.updated, 'note', v.note, 'size', length(v.data)) order by v.id desc), '[]')
    from bb.versions v left join bb.profiles p on p.id = v.author where v.game = p_game);
end $$;
/** Rolling back adds a copy on top, so nothing is lost. Returns the world for live rooms to load. */
create or replace function public.bb_restore(p_game uuid, p_version bigint) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); v bb.versions;
begin
  perform bb.need(p_game, u, '{owner,coowner}');
  select * into v from bb.versions where game = p_game and id = p_version;
  if v.id is null then perform bb.fail('That version is gone'); end if;
  insert into bb.versions (game, author, note, auto, data) values (p_game, u, 'Rolled back to ' || to_char(v.updated, 'Mon DD HH24:MI'), false, v.data);
  delete from bb.versions where game = p_game and id not in (select id from bb.versions where game = p_game order by id desc limit 10);
  return translate(encode(v.data, 'base64'), E'\n', '');
end $$;

-- ------------------------------------------------------------------ people
create or replace function public.bb_profile(p_user text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me(); t uuid := bb.uid_of(p_user); p bb.profiles; f bb.friends;
begin
  select * into p from bb.profiles where id = t;
  select * into f from bb.friends where (a = u and b = t) or (a = t and b = u);
  return bb.person(p, u) || jsonb_build_object('bio', p.bio, 'created', p.created, 'minutes', p.minutes, 'admin', p.admin, 'me', t = u,
    'friend', case when f.a is null then 'none' when f.accepted then 'friends' when f.a = u then 'sent' else 'received' end,
    'blocked', exists (select 1 from bb.blocks where who = u and target = t),
    'friends', (select count(*) from bb.friends where accepted and (a = t or b = t)),
    'plays', (select coalesce(sum(plays), 0) from bb.games where owner = t),
    'games', public.bb_games(p_owner => p.username, p_sort => 'updated'),
    'favorites', (select coalesce(jsonb_agg(bb.card(g, u)), '[]') from bb.games g join bb.reactions r on r.game = g.id and r.who = t and r.kind = 'favorite' where g.visibility = 'public' and bb.listed(g, u)));
end $$;
create or replace function public.bb_friends() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin
  return jsonb_build_object(
    'friends', (select coalesce(jsonb_agg(bb.person(p, u) || jsonb_build_object('unread', (select count(*) from bb.messages m where m.sender = p.id and m.recipient = u and not m.read)) order by p.last_seen desc), '[]')
      from bb.friends f join bb.profiles p on p.id = case when f.a = u then f.b else f.a end where f.accepted and u in (f.a, f.b)),
    'incoming', (select coalesce(jsonb_agg(bb.person(p, u)), '[]') from bb.friends f join bb.profiles p on p.id = f.a where f.b = u and not f.accepted),
    'outgoing', (select coalesce(jsonb_agg(bb.person(p, u)), '[]') from bb.friends f join bb.profiles p on p.id = f.b where f.a = u and not f.accepted),
    'blocked', (select coalesce(jsonb_agg(p.username), '[]') from bb.blocks b join bb.profiles p on p.id = b.target where b.who = u));
end $$;
create or replace function public.bb_friend(p_user text, p_action text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); t uuid := bb.uid_of(p_user);
begin
  if t = u then perform bb.fail('That is you'); end if;
  if p_action = 'add' then
    if bb.is_blocked(u, t) then perform bb.fail('You cannot add this player'); end if;
    if exists (select 1 from bb.friends where a = t and b = u) then update bb.friends set accepted = true where a = t and b = u;
    else insert into bb.friends (a, b) values (u, t) on conflict do nothing; end if;
  elsif p_action = 'remove' then delete from bb.friends where (a = u and b = t) or (a = t and b = u);
  elsif p_action = 'block' then
    delete from bb.friends where (a = u and b = t) or (a = t and b = u);
    insert into bb.blocks values (u, t) on conflict do nothing;
  elsif p_action = 'unblock' then delete from bb.blocks where who = u and target = t;
  else perform bb.fail('Unknown action'); end if;
  return public.bb_friends();
end $$;
create or replace function public.bb_people(p_q text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin return (select coalesce(jsonb_agg(bb.person(p, u)), '[]') from (select * from bb.profiles where username ilike '%' || replace(replace(p_q, '%', ''), '_', '\_') || '%' and not banned order by last_seen desc limit 20) p); end $$;
/** Everyone who has signed up, except banned accounts. */
create or replace function public.bb_players(p_q text default '', p_sort text default 'active', p_limit int default 48, p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me(); w text := '%' || replace(replace(lower(trim(p_q)), '%', ''), '_', '\_') || '%';
begin
  return jsonb_build_object('total', (select count(*) from bb.profiles where not banned and lower(username) like w),
    'players', (select coalesce(jsonb_agg(x order by rn), '[]') from (
      select bb.person(p, u) || jsonb_build_object('created', p.created, 'admin', p.admin, 'me', p.id = u, 'friend', bb.is_friend(p.id, u)) x,
        row_number() over (order by case p_sort when 'active' then p.last_seen when 'new' then p.created end desc nulls last, lower(p.username)) rn
      from bb.profiles p where not p.banned and lower(p.username) like w order by rn limit least(p_limit, 100) offset p_offset) q));
end $$;
create or replace function public.bb_send(p_user text, p_body text, p_game uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); t uuid; pr text; m bb.messages;
begin
  if length(trim(p_body)) = 0 then perform bb.fail('Say something first'); end if;
  if (select count(*) from bb.messages where sender = u and at > now() - interval '10 seconds') >= 8 then perform bb.fail('Slow down a little'); end if;
  if p_user is not null then
    t := bb.uid_of(p_user);
    if bb.is_blocked(u, t) then perform bb.fail('You cannot message this player'); end if;
    select privacy->>(case when p_game is null then 'dm' else 'invite' end) into pr from bb.profiles where id = t;
    if pr = 'nobody' or (pr = 'friends' and not bb.is_friend(u, t)) then perform bb.fail('This player only accepts messages from friends'); end if;
  end if;
  if p_game is not null then perform bb.need(p_game, u, '{owner,coowner,builder,visitor}'); end if;
  insert into bb.messages (sender, recipient, body, game) values (u, t, left(trim(p_body), 500), p_game) returning * into m;
  if t is null then delete from bb.messages where recipient is null and id < (select id from bb.messages where recipient is null order by id desc offset 300 limit 1); end if;
  return jsonb_build_object('id', m.id, 'to', t);
end $$;
/** With a name: that conversation, marked read. Without: the lobby. */
create or replace function public.bb_messages(p_user text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); t uuid;
begin
  if p_user is not null then t := bb.uid_of(p_user); update bb.messages set read = true where recipient = u and sender = t and not read; end if;
  return (select coalesce(jsonb_agg(x order by id), '[]') from (select m.id, jsonb_build_object('id', m.id, 'from', p.username, 'avatar', p.avatar, 'admin', p.admin, 'body', m.body, 'at', m.at,
      'game', (select jsonb_build_object('id', g.id, 'name', g.name) from bb.games g where g.id = m.game)) x
    from bb.messages m join bb.profiles p on p.id = m.sender
    where case when t is null then m.recipient is null and not bb.is_blocked(u, m.sender) else (m.sender = u and m.recipient = t) or (m.sender = t and m.recipient = u) end order by m.id desc limit 80) q);
end $$;
create or replace function public.bb_inbox() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin return (select coalesce(jsonb_agg(x order by at desc), '[]') from (
  select distinct on (o) m.at, bb.person(p, u) || jsonb_build_object('last', m.body, 'at', m.at, 'unread', (select count(*) from bb.messages n where n.sender = p.id and n.recipient = u and not n.read)) x
  from (select *, case when sender = u then recipient else sender end o from bb.messages where recipient is not null and u in (sender, recipient)) m join bb.profiles p on p.id = m.o order by o, m.id desc) q); end $$;

/** Lets a client nudge someone's screen to refresh. */
create or replace function public.bb_ping_id(p_user text) returns uuid language plpgsql stable security definer set search_path = '' as $$
begin perform bb.me(); return bb.uid_of(p_user); end $$;

-- ------------------------------------------------------------------ prefabs
create or replace function public.bb_save_prefab(p_name text, p_vis text, p_size int[], p_thumb text, p_data text) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); n uuid;
begin
  if (select count(*) from bb.prefabs where owner = u) >= 100 then perform bb.fail('You can keep up to 100 prefabs'); end if;
  if length(p_data) > 3000000 or length(p_thumb) > 200000 or p_thumb !~ '^data:image/' then perform bb.fail('This prefab is too large'); end if;
  insert into bb.prefabs (owner, name, visibility, size, thumb, data) values (u, left(trim(p_name), 40), p_vis, p_size, p_thumb, decode(p_data, 'base64')) returning id into n;
  return n;
end $$;
create or replace function public.bb_prefabs(p_scope text default 'mine') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'owner', p.username, 'mine', f.owner = u, 'visibility', f.visibility, 'size', f.size, 'thumb', f.thumb) order by f.created desc), '[]')
  from (select * from bb.prefabs f where case p_scope when 'mine' then f.owner = u when 'friends' then f.owner <> u and f.visibility in ('friends','public') and bb.is_friend(f.owner, u) else f.visibility = 'public' end order by created desc limit 60) f join bb.profiles p on p.id = f.owner); end $$;
create or replace function public.bb_prefab(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin return (select translate(encode(data, 'base64'), E'\n', '') from bb.prefabs where id = p_id and (owner = u or visibility = 'public' or (visibility = 'friends' and bb.is_friend(owner, u)))); end $$;
create or replace function public.bb_delete_prefab(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin delete from bb.prefabs where id = p_id and owner = bb.me(); end $$;

-- ------------------------------------------------------------------ designs
create or replace function public.bb_save_design(p_kind text, p_name text, p_vis text, p_data jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me(); n uuid;
begin
  if (select count(*) from bb.designs where owner = u) >= 200 then perform bb.fail('You can keep up to 200 designs'); end if;
  if length(p_data::text) > 60000 then perform bb.fail('This design is too large'); end if;
  insert into bb.designs (owner, kind, name, visibility, data) values (u, p_kind, left(trim(p_name), 40), p_vis, p_data) returning id into n;
  return n;
end $$;
create or replace function public.bb_designs(p_kind text, p_scope text default 'mine') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := bb.me();
begin return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'owner', p.username, 'mine', f.owner = u, 'visibility', f.visibility, 'data', f.data) order by f.created desc), '[]')
  from (select * from bb.designs f where kind = p_kind and case p_scope when 'mine' then f.owner = u when 'friends' then f.owner <> u and f.visibility in ('friends','public') and bb.is_friend(f.owner, u) else f.visibility = 'public' end order by created desc limit 120) f join bb.profiles p on p.id = f.owner); end $$;
create or replace function public.bb_delete_design(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me();
begin delete from bb.designs where id = p_id and (owner = u or (select admin from bb.profiles where id = u)); end $$;

-- ------------------------------------------------------------------ feedback
create or replace function public.bb_feedback(p_kind text, p_body text, p_info jsonb default '{}', p_game uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.me();
begin
  if (select count(*) from bb.feedback where who = u and created > now() - interval '1 day') >= 30 then perform bb.fail('That is a lot for one day. Please send more tomorrow'); end if;
  if length(trim(p_body)) = 0 then perform bb.fail('Write something first'); end if;
  if length(p_info::text) > 2000 then p_info := '{}'; end if;
  insert into bb.feedback (who, name, kind, body, info, game) values (u, (select username from bb.profiles where id = u), p_kind, left(trim(p_body), 2000), p_info, (select id from bb.games where id = p_game));
  return '{"ok":true}';
end $$;
create or replace function public.bb_feedback_list(p_archived boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform bb.admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'from', f.name, 'kind', f.kind, 'body', f.body, 'info', f.info, 'archived', f.archived, 'created', f.created,
    'game', (select jsonb_build_object('id', g.id, 'name', g.name) from bb.games g where g.id = f.game)) order by f.id desc), '[]') from (select * from bb.feedback where archived = p_archived order by id desc limit 300) f);
end $$;

-- ------------------------------------------------------------------ admin
create or replace function public.bb_admin_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform bb.admin();
  return jsonb_build_object('users', (select count(*) from bb.profiles), 'online', (select count(*) from bb.profiles where last_seen > now() - interval '100 seconds'),
    'games', (select count(*) from bb.games), 'plays', (select coalesce(sum(plays), 0) from bb.games), 'plays_week', (select count(*) from bb.plays where at > now() - interval '7 days'),
    'reviews', (select count(*) from bb.reviews), 'db_bytes', pg_database_size(current_database()), 'worlds_bytes', (select coalesce(sum(length(data)), 0) from bb.versions), 'signups', (select signups from bb.config),
    'daily', (select jsonb_agg(jsonb_build_object('day', d::date, 'plays', (select count(*) from bb.plays where at >= d and at < d + interval '1 day')) order by d) from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') d),
    'people', (select jsonb_agg(jsonb_build_object('username', username, 'banned', banned, 'admin', admin, 'coins', coins, 'created', created, 'last_seen', last_seen, 'minutes', minutes, 'games', (select count(*) from bb.games where owner = p.id)) order by last_seen desc) from bb.profiles p),
    'allgames', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'owner', p.username, 'visibility', g.visibility, 'featured', g.featured, 'plays', g.plays, 'bytes', (select coalesce(sum(length(data)), 0) from bb.versions where game = g.id)) order by g.updated desc), '[]') from bb.games g join bb.profiles p on p.id = g.owner),
    'recent_reviews', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('game', g.id, 'name', g.name, 'username', p.username, 'stars', r.stars, 'body', r.body) x from bb.reviews r join bb.games g on g.id = r.game join bb.profiles p on p.id = r.who order by coalesce(r.edited, r.created) desc limit 30) q));
end $$;
create or replace function public.bb_admin_act(p_action text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := bb.admin(); t uuid;
begin
  if p ? 'user' then t := bb.uid_of(p->>'user'); end if;
  if p_action = 'reset_password' then
    if length(coalesce(p->>'password', '')) < 8 then perform bb.fail('Use at least 8 characters'); end if;
    update auth.users set encrypted_password = extensions.crypt(p->>'password', extensions.gen_salt('bf')) where id = t;
  elsif p_action in ('ban','unban') then
    if t = u then perform bb.fail('You cannot ban yourself'); end if;
    update bb.profiles set banned = p_action = 'ban' where id = t;
  elsif p_action = 'delete_user' then
    if t = u then perform bb.fail('You cannot delete yourself'); end if;
    delete from auth.users where id = t;
  elsif p_action = 'coins' then perform bb.pay(t, greatest((p->>'amount')::int, -(select coins from bb.profiles where id = t)), 'From the admin');
  elsif p_action = 'feature' then update bb.games set featured = (p->>'on')::boolean where id = (p->>'game')::uuid;
  elsif p_action = 'delete_game' then delete from bb.games where id = (p->>'game')::uuid;
  elsif p_action = 'delete_review' then delete from bb.reviews where game = (p->>'game')::uuid and who = t;
  elsif p_action = 'delete_message' then delete from bb.messages where id = (p->>'id')::bigint and recipient is null;
  elsif p_action = 'feedback_archive' then update bb.feedback set archived = (p->>'on')::boolean where id = (p->>'id')::bigint;
  elsif p_action = 'feedback_delete' then delete from bb.feedback where id = (p->>'id')::bigint;
  elsif p_action = 'signups' then update bb.config set signups = (p->>'on')::boolean;
  else perform bb.fail('Unknown action'); end if;
  return '{"ok":true}';
end $$;

-- ------------------------------------------------------------------ changelog
create or replace function public.bb_changelog() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform bb.me(); return (select coalesce(jsonb_object_agg(key, data), '{}') from bb.changelog); end $$;
/** Stores one version's entry. Without data, the site's own words come back, or an added entry goes away. */
create or replace function public.bb_changelog_save(p_key text, p_data jsonb default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform bb.admin();
  if p_data is null or jsonb_typeof(p_data) = 'null' then delete from bb.changelog where key = p_key; return '{"ok":true}'; end if;
  if jsonb_typeof(p_data) <> 'object' or length(trim(coalesce(p_data->>'name', ''))) = 0 then perform bb.fail('Give this entry a title'); end if;
  if length(p_data::text) > 100000 then perform bb.fail('This entry is too long'); end if;
  if length(coalesce(p_key, '')) not between 1 and 80 then perform bb.fail('Unknown entry'); end if;
  if (select count(*) from bb.changelog where key <> p_key) >= 200 then perform bb.fail('There are too many entries'); end if;
  insert into bb.changelog (key, data) values (p_key, p_data) on conflict (key) do update set data = excluded.data, updated = now();
  return '{"ok":true}';
end $$;

/** Lets the site notice when this file needs to be run again. */
create or replace function public.bb_version() returns int language sql immutable set search_path = '' as $$ select 5 $$;

-- Only signed-in players may call the API; the name check is the one exception.
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'bb\_%' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
    if f.proname = 'bb_username_free' then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;

-- ------------------------------------------------------------------ shop prices
insert into bb.catalog (id, price) values
  ('hair_none', 0),
  ('hair_short', 0),
  ('hair_bob', 0),
  ('hair_long', 0),
  ('hair_spiky', 0),
  ('hair_curly', 0),
  ('hair_tail', 0),
  ('hair_bun', 0),
  ('hair_mohawk', 60),
  ('hair_braids', 80),
  ('hair_flame', 400),
  ('hat_none', 0),
  ('hat_cap', 0),
  ('hat_beanie', 0),
  ('hat_hard', 0),
  ('hat_bucket', 40),
  ('hat_party', 50),
  ('hat_phones', 90),
  ('hat_ears', 100),
  ('hat_chef', 100),
  ('hat_flower', 120),
  ('hat_top', 150),
  ('hat_prop', 180),
  ('hat_wizard', 220),
  ('hat_horns', 260),
  ('hat_halo', 350),
  ('hat_crown', 500),
  ('hat_space', 450),
  ('face_smile', 0),
  ('face_grin', 0),
  ('face_calm', 0),
  ('face_blush', 0),
  ('face_wink', 0),
  ('face_freckle', 0),
  ('face_sleepy', 30),
  ('face_shock', 30),
  ('face_shades', 120),
  ('face_cat', 120),
  ('face_villain', 150),
  ('face_robot', 300),
  ('shirt_tee', 0),
  ('shirt_long', 0),
  ('shirt_stripe', 0),
  ('shirt_hoodie', 0),
  ('shirt_vest', 0),
  ('shirt_flannel', 40),
  ('shirt_overall', 60),
  ('shirt_heart', 80),
  ('shirt_jersey', 80),
  ('shirt_tux', 200),
  ('shirt_armor', 320),
  ('shirt_astro', 380),
  ('pants_plain', 0),
  ('pants_shorts', 0),
  ('pants_jeans', 0),
  ('pants_stripe', 40),
  ('pants_cargo', 50),
  ('pants_skirt', 50),
  ('pants_armor', 260),
  ('shoes_none', 0),
  ('shoes_sneak', 0),
  ('shoes_boots', 0),
  ('shoes_roller', 160),
  ('shoes_glow', 240),
  ('back_none', 0),
  ('back_pack', 0),
  ('back_cape', 140),
  ('back_guitar', 180),
  ('back_balloon', 200),
  ('back_jet', 420),
  ('back_wings', 600)
on conflict (id) do update set price = excluded.price;

notify pgrst, 'reload schema';
select 'Brickbound is ready' as status;
