-- Quiz Night: the whole database, in one file
--
-- How to use it: open your Supabase project, go to SQL Editor, paste this file
-- and press Run. The last line of the result says whether everything is ready.
-- Add your host account first (Authentication > Users > Add user), so that the
-- script can make it the host.
--
-- How it is put together:
--   * Hosts sign in with an e-mail and a password, and are listed in
--     private.admins. An account that is not on that list can do nothing.
--   * Players sign in anonymously and only know the PIN of a game.
--   * Players never read questions or answers. The game row carries a public
--     copy of the current question; the correct answer appears in it when the
--     host reveals it.
--   * Every step of a live game is a function in this file, with the database
--     clock as the only clock that counts. Errors are short codes
--     (GAME_NOT_FOUND, ...) that the app turns into sentences.

begin;

do $$
begin
  if to_regclass('public.quizzes') is not null then
    raise exception 'There is already a "quizzes" table in this project. Nothing was changed.';
  end if;
end;
$$;

-- Functions and tables in "private" cannot be reached through the API.
create schema if not exists private;

-- Tables ======================================================================

create type public.media_type as enum ('none', 'image_upload', 'image_url', 'video_upload', 'youtube');
create type public.game_mode as enum ('individual', 'team');
create type public.game_phase as enum ('lobby', 'question', 'reveal', 'leaderboard', 'podium', 'ended');

create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 500),
  music_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index quizzes_owner_idx on public.quizzes (owner_id);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  position integer not null default 0,
  text text not null default '' check (char_length(text) <= 300),
  media_type public.media_type not null default 'none',
  media_url text,
  storage_path text,
  youtube_id text,
  youtube_start numeric check (youtube_start >= 0),
  youtube_end numeric check (youtube_end >= 0),
  -- Video length in seconds; answers open only after this much time.
  media_duration_sec numeric check (media_duration_sec between 0 and 600),
  time_limit_sec integer not null default 20 check (time_limit_sec between 5 and 240),
  options jsonb not null default '["", "", "", ""]'::jsonb,
  -- The same options in English, for players who use the app in English.
  options_en jsonb,
  correct_index integer not null default 0,
  host_note text not null default '' check (char_length(host_note) <= 1000),
  -- The "proof": a clip or picture that settles the answer, played after it.
  reveal_media_type public.media_type not null default 'none',
  reveal_media_url text,
  reveal_storage_path text,
  reveal_youtube_id text,
  reveal_youtube_start numeric check (reveal_youtube_start >= 0),
  reveal_youtube_end numeric check (reveal_youtube_end >= 0),
  reveal_media_duration_sec numeric check (reveal_media_duration_sec between 0 and 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- CASE keeps jsonb_array_length from running on a non-array.
  constraint questions_options_valid check (
    case
      when jsonb_typeof(options) = 'array' then
        jsonb_array_length(options) between 2 and 4
        and correct_index between 0 and jsonb_array_length(options) - 1
      else false
    end
  ),
  constraint questions_options_en_valid check (
    case
      when options_en is null then true
      when jsonb_typeof(options_en) = 'array' then jsonb_array_length(options_en) <= 4
      else false
    end
  )
);
create index questions_quiz_position_idx on public.questions (quiz_id, position);

create table public.games (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  host_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  pin text not null check (pin ~ '^[0-9]{6}$'),
  title text not null,
  mode public.game_mode not null default 'individual',
  phase public.game_phase not null default 'lobby',
  -- Question order is fixed when the game is created, so editing the quiz
  -- during a game cannot shift questions under the players.
  question_ids uuid[] not null,
  current_index integer not null default -1,
  current_question_id uuid,
  starts_at timestamptz,
  answers_open_at timestamptz,
  answers_close_at timestamptz,
  -- Public copy of the current question: never contains the correct answer.
  current_question jsonb,
  -- Media of the following question, so players can preload it.
  next_media jsonb,
  -- Written by reveal_question: correct answer, option counts, points, totals.
  reveal jsonb,
  answered_count integer not null default 0,
  -- Ids of the players who have answered; what they chose stays with the host.
  answered_by jsonb not null default '[]',
  proof_started_at timestamptz,
  music_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index games_active_pin_idx on public.games (pin) where phase <> 'ended';
create index games_host_idx on public.games (host_id);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  color text not null default '#F4C430',
  emoji text not null default '🙂',
  score integer not null default 0,
  created_at timestamptz not null default now(),
  unique (game_id, name)
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 20),
  avatar text not null default '🙂',
  team_id uuid references public.teams (id) on delete set null,
  score integer not null default 0,
  is_kicked boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (game_id, user_id)
);
create unique index players_game_nickname_idx on public.players (game_id, lower(nickname));
create index players_team_idx on public.players (team_id);

create table public.answers (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  option_index integer not null,
  answered_at timestamptz not null default now(),
  response_ms integer not null,
  is_correct boolean not null,
  points integer not null,
  unique (game_id, question_id, player_id)
);
create index answers_player_idx on public.answers (player_id);

-- Pictures players choose from, and the stickers next to "Correct!" and "Wrong".
create table public.avatars (
  -- A short slug: it is what players.avatar stores.
  id text primary key check (id ~ '^[a-z0-9-]{1,32}$'),
  label text not null default '' check (char_length(label) <= 40),
  image_url text not null,
  storage_path text,
  position integer not null default 0,
  -- Set on photos that players add of themselves.
  uploaded_by uuid,
  created_at timestamptz not null default now()
);

create table public.stickers (
  id uuid primary key default gen_random_uuid(),
  -- When it shows: on a correct answer, a wrong one, or either.
  kind text not null default 'any' check (kind in ('correct', 'wrong', 'any')),
  label text not null default '' check (char_length(label) <= 40),
  image_url text not null,
  storage_path text,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

-- Messages players send to the host from the tab at the side of the screen.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid(),
  kind text not null default 'idea' check (kind in ('idea', 'bug', 'love')),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  nickname text check (char_length(nickname) <= 40),
  game_id uuid references public.games (id) on delete set null,
  page text check (char_length(page) <= 200),
  user_agent text check (char_length(user_agent) <= 400),
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index feedback_created_at_idx on public.feedback (created_at desc);

-- Wrong PINs, so that nobody can guess their way into a game.
create table private.pin_misses (
  user_id uuid not null,
  missed_at timestamptz not null default now()
);
create index pin_misses_user on private.pin_misses (user_id, missed_at);

alter publication supabase_realtime add table public.games, public.players, public.teams, public.answers;

-- Who may do what ==============================================================

-- A host: signed in with an account that is on the list.
create function public.is_admin() returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
     and exists (select 1 from private.admins a where a.user_id = auth.uid())
$$;

create function public.is_game_host(p_game_id uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.games g where g.id = p_game_id and g.host_id = auth.uid()
  )
$$;

create function public.is_game_player(p_game_id uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.players p
    where p.game_id = p_game_id and p.user_id = auth.uid() and not p.is_kicked
  )
$$;

alter table private.admins enable row level security;
alter table private.pin_misses enable row level security;
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.games enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.answers enable row level security;
alter table public.avatars enable row level security;
alter table public.stickers enable row level security;
alter table public.feedback enable row level security;

create policy quizzes_owner_all on public.quizzes
  for all to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_admin()))
  with check (owner_id = (select auth.uid()) and (select public.is_admin()));

create policy questions_owner_all on public.questions
  for all to authenticated
  using (exists (
    select 1 from public.quizzes q where q.id = quiz_id and q.owner_id = (select auth.uid())
  ))
  with check ((select public.is_admin()) and exists (
    select 1 from public.quizzes q where q.id = quiz_id and q.owner_id = (select auth.uid())
  ));

create policy games_select on public.games
  for select to authenticated
  using (host_id = (select auth.uid()) or public.is_game_player(id));

create policy games_host_delete on public.games
  for delete to authenticated
  using (host_id = (select auth.uid()));

create policy teams_select on public.teams
  for select to authenticated
  using (public.is_game_host(game_id) or public.is_game_player(game_id));

create policy teams_host_insert on public.teams
  for insert to authenticated
  with check (public.is_game_host(game_id));

create policy teams_host_update on public.teams
  for update to authenticated
  using (public.is_game_host(game_id))
  with check (public.is_game_host(game_id));

create policy teams_host_delete on public.teams
  for delete to authenticated
  using (public.is_game_host(game_id));

-- A kicked player can still read their own row, so their screen learns about it.
create policy players_select on public.players
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_game_host(game_id)
    or public.is_game_player(game_id)
  );

create policy answers_host_select on public.answers
  for select to authenticated
  using (public.is_game_host(game_id));

-- Photos of players are for the host, their owner, and people with a PIN
-- (through list_avatars below); the pictures the app ships with are for everyone.
create policy avatars_read on public.avatars for select to authenticated
  using (uploaded_by is null or uploaded_by = (select auth.uid()) or (select public.is_admin()));
create policy avatars_admin_write on public.avatars for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy stickers_read on public.stickers for select to authenticated using (true);
create policy stickers_admin_write on public.stickers for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy feedback_send on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and done = false);
create policy feedback_admin_read on public.feedback for select to authenticated
  using ((select public.is_admin()));
create policy feedback_admin_update on public.feedback for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy feedback_admin_delete on public.feedback for delete to authenticated
  using ((select public.is_admin()));

-- Uploaded files: anyone with the address can open one (the names are random),
-- only the host can add, list or delete them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quiz-media', 'quiz-media', true, 52428800, array['image/*', 'video/*', 'audio/*'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy quiz_media_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'quiz-media' and (select public.is_admin()));

create policy quiz_media_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'quiz-media' and owner_id = (select auth.uid())::text);

create policy quiz_media_owner_update on storage.objects
  for update to authenticated
  using (bucket_id = 'quiz-media' and owner_id = (select auth.uid())::text);

create policy quiz_media_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'quiz-media' and owner_id = (select auth.uid())::text);

-- Keeping rows up to date ======================================================

create function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger quizzes_touch before update on public.quizzes
  for each row execute function public.touch_updated_at();
create trigger questions_touch before update on public.questions
  for each row execute function public.touch_updated_at();
create trigger games_touch before update on public.games
  for each row execute function public.touch_updated_at();

-- Moving on stops a proof clip that is still playing.
create function private.clear_proof() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.phase is distinct from old.phase and new.phase <> 'reveal' then
    new.proof_started_at := null;
  end if;
  return new;
end;
$$;

create trigger games_clear_proof before update on public.games
  for each row execute function private.clear_proof();

-- Runs whenever a question starts, is cancelled or gets an answer, inside the
-- same change of the game row, so the list always matches answered_count.
create function private.list_answered() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.answered_by := coalesce((
    select jsonb_agg(a.player_id order by a.answered_at)
    from public.answers a
    where a.game_id = new.id and a.question_id = new.current_question_id
  ), '[]');
  return new;
end;
$$;

create trigger games_answered before update of answered_count, current_question_id on public.games
  for each row execute function private.list_answered();

-- Helpers ======================================================================

-- Seconds of "get ready" countdown before each question appears.
create function private.lead_seconds() returns integer
language sql
immutable
as $$ select 5 $$;

-- A correct answer is worth 1000 points at 0 ms, falling evenly to 500 at the
-- end of the time limit.
create function public.answer_points(p_response_ms integer, p_limit_ms integer) returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_limit_ms <= 0 then 0
    else round(
      1000 * (1 - (least(greatest(p_response_ms, 0), p_limit_ms)::numeric / p_limit_ms) / 2)
    )::integer
  end
$$;

create function public.server_now() returns timestamptz
language sql
volatile
set search_path = ''
as $$ select clock_timestamp() $$;

create function private.question_media(q public.questions) returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when q.id is null or q.media_type = 'none' then null
    else jsonb_build_object(
      'media_type', q.media_type,
      'media_url', q.media_url,
      'youtube_id', q.youtube_id,
      'youtube_start', q.youtube_start,
      'youtube_end', q.youtube_end
    )
  end
$$;

create function private.proof_media(q public.questions) returns jsonb
language sql
stable
set search_path = ''
as $$
  select case
    when q.id is null or q.reveal_media_type = 'none' then null
    else jsonb_build_object(
      'media_type', q.reveal_media_type,
      'media_url', q.reveal_media_url,
      'youtube_id', q.reveal_youtube_id,
      'youtube_start', q.reveal_youtube_start,
      'youtube_end', q.reveal_youtube_end,
      'media_duration_sec', q.reveal_media_duration_sec
    )
  end
$$;

-- What players get to see of a question: everything but the answer.
create function private.public_question(q public.questions, p_index integer, p_total integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', q.id,
    'index', p_index,
    'total', p_total,
    'text', q.text,
    'media_type', q.media_type,
    'media_url', q.media_url,
    'youtube_id', q.youtube_id,
    'youtube_start', q.youtube_start,
    'youtube_end', q.youtube_end,
    'media_duration_sec', q.media_duration_sec,
    'time_limit_sec', q.time_limit_sec,
    'options', q.options,
    'options_en', q.options_en
  )
$$;

-- Locks the game row for the rest of the transaction and checks the caller hosts it.
create function private.host_game(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  select * into g from public.games where id = p_game_id for update;
  if not found then
    raise exception 'GAME_NOT_FOUND';
  end if;
  if g.host_id is distinct from auth.uid() then
    raise exception 'NOT_HOST';
  end if;
  return g;
end;
$$;

create function private.smallest_team(p_game_id uuid) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select t.id
  from public.teams t
  left join public.players p on p.team_id = t.id and not p.is_kicked
  where t.game_id = p_game_id
  group by t.id, t.created_at
  order by count(p.id), t.created_at
  limit 1
$$;

-- A team's points for one question: the average of its members' points. Members
-- who did not answer count as 0, so team size does not matter.
create function private.team_points(p_game_id uuid, p_question_id uuid)
returns table (team_id uuid, pts integer)
language sql
stable
set search_path = ''
as $$
  select t.id, coalesce(round(avg(coalesce(a.points, 0))), 0)::integer
  from public.teams t
  left join public.players p on p.team_id = t.id and not p.is_kicked
  left join public.answers a
    on a.player_id = p.id and a.game_id = p_game_id and a.question_id = p_question_id
  where t.game_id = p_game_id
  group by t.id;
$$;

-- Builds the reveal of the game's current question from the answers and the
-- scores as they are now; it changes nothing.
create function private.build_reveal(g public.games, q public.questions) returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'question_id', q.id,
    'correct_index', q.correct_index,
    'counts', (
      select coalesce(jsonb_agg(coalesce(c.cnt, 0) order by i.idx), '[]'::jsonb)
      from generate_series(0, jsonb_array_length(q.options) - 1) as i (idx)
      left join (
        select option_index, count(*) as cnt
        from public.answers
        where game_id = g.id and question_id = q.id
        group by option_index
      ) c on c.option_index = i.idx
    ),
    'results', (
      select coalesce(jsonb_object_agg(
        a.player_id,
        jsonb_build_object('o', a.option_index, 'c', a.is_correct, 'p', a.points, 'ms', a.response_ms)
      ), '{}'::jsonb)
      from public.answers a
      where a.game_id = g.id and a.question_id = q.id
    ),
    'totals', (
      select coalesce(jsonb_object_agg(id, score), '{}'::jsonb)
      from public.players where game_id = g.id and not is_kicked
    ),
    'team_points', case when g.mode = 'team' then (
      select coalesce(jsonb_object_agg(team_id, pts), '{}'::jsonb)
      from private.team_points(g.id, q.id)
    ) end,
    'team_totals', case when g.mode = 'team' then (
      select coalesce(jsonb_object_agg(id, score), '{}'::jsonb)
      from public.teams where game_id = g.id
    ) end,
    'proof', private.proof_media(q)
  );
$$;

-- The open game with this PIN, or an empty row. A miss is written down, so
-- callers must return normally after one: an exception would undo the note.
create function private.game_by_pin(p_pin text) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  g public.games;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  -- One try at a time per session, or many at once would slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 11));
  if (select count(*) from private.pin_misses where user_id = v_uid and missed_at > now() - interval '10 minutes') >= 20 then
    raise exception 'TOO_MANY_TRIES';
  end if;
  select * into g from public.games
  where pin = btrim(p_pin) and phase <> 'ended'
  order by created_at desc
  limit 1;
  if not found then
    delete from private.pin_misses where missed_at < now() - interval '1 day';
    insert into private.pin_misses (user_id) values (v_uid);
    return null;
  end if;
  return g;
end;
$$;

-- The host =====================================================================

create function public.create_game(p_quiz_id uuid, p_mode public.game_mode default 'individual')
returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quiz public.quizzes;
  v_ids uuid[];
  v_first public.questions;
  v_pin text;
  v_game public.games;
begin
  if not public.is_admin() then
    raise exception 'NOT_ADMIN';
  end if;
  select * into v_quiz from public.quizzes where id = p_quiz_id and owner_id = auth.uid();
  if not found then
    raise exception 'QUIZ_NOT_FOUND';
  end if;
  select array_agg(id order by position, created_at) into v_ids
  from public.questions where quiz_id = p_quiz_id;
  if v_ids is null then
    raise exception 'NO_QUESTIONS';
  end if;
  loop
    v_pin := lpad(floor(random() * 1000000)::integer::text, 6, '0');
    exit when not exists (select 1 from public.games where pin = v_pin and phase <> 'ended');
  end loop;
  select * into v_first from public.questions where id = v_ids[1];
  insert into public.games (quiz_id, host_id, pin, title, mode, question_ids, next_media, music_url)
  values (
    p_quiz_id, auth.uid(), v_pin, v_quiz.title, coalesce(p_mode, 'individual'), v_ids,
    private.question_media(v_first), v_quiz.music_url
  )
  returning * into v_game;
  return v_game;
end;
$$;

create function public.set_game_mode(p_game_id uuid, p_mode public.game_mode) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  g := private.host_game(p_game_id);
  if g.phase <> 'lobby' then
    raise exception 'BAD_PHASE';
  end if;
  update public.games set mode = p_mode where id = g.id returning * into g;
  return g;
end;
$$;

create function public.start_question(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
  q public.questions;
  v_next public.questions;
  v_total integer;
  v_idx integer;
  v_media_sec double precision := 0;
  v_starts timestamptz;
  v_open timestamptz;
  r record;
begin
  g := private.host_game(p_game_id);
  if g.phase not in ('lobby', 'reveal', 'leaderboard') then
    raise exception 'BAD_PHASE';
  end if;
  v_total := cardinality(g.question_ids);

  if g.phase = 'lobby' and g.mode = 'team' then
    if not exists (select 1 from public.teams where game_id = g.id) then
      raise exception 'NO_TEAMS';
    end if;
    for r in
      select id from public.players
      where game_id = g.id and team_id is null and not is_kicked
      order by joined_at
    loop
      update public.players set team_id = private.smallest_team(g.id) where id = r.id;
    end loop;
  end if;

  -- Skip questions deleted from the quiz since the game was created.
  v_idx := g.current_index;
  loop
    v_idx := v_idx + 1;
    if v_idx >= v_total then
      raise exception 'NO_MORE_QUESTIONS';
    end if;
    select * into q from public.questions where id = g.question_ids[v_idx + 1];
    exit when found;
  end loop;

  if q.media_type in ('video_upload', 'youtube') then
    v_media_sec := coalesce(q.media_duration_sec, 0);
  end if;
  v_starts := clock_timestamp() + make_interval(secs => private.lead_seconds());
  v_open := v_starts + make_interval(secs => v_media_sec);
  select * into v_next from public.questions where id = g.question_ids[v_idx + 2];

  update public.games set
    phase = 'question',
    current_index = v_idx,
    current_question_id = q.id,
    starts_at = v_starts,
    answers_open_at = v_open,
    answers_close_at = v_open + make_interval(secs => q.time_limit_sec),
    current_question = private.public_question(q, v_idx, v_total),
    next_media = private.question_media(v_next),
    reveal = null,
    answered_count = 0
  where id = g.id
  returning * into g;
  return g;
end;
$$;

create function public.close_answers(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
  v_now timestamptz := clock_timestamp();
begin
  g := private.host_game(p_game_id);
  if g.phase <> 'question' then
    raise exception 'BAD_PHASE';
  end if;
  update public.games set
    answers_open_at = least(answers_open_at, v_now),
    answers_close_at = least(answers_close_at, v_now)
  where id = g.id
  returning * into g;
  return g;
end;
$$;

create function public.reveal_question(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
  q public.questions;
begin
  g := private.host_game(p_game_id);
  if g.phase <> 'question' then
    raise exception 'BAD_PHASE';
  end if;
  select * into q from public.questions where id = g.current_question_id;

  update public.players p set score = p.score + a.points
  from public.answers a
  where a.player_id = p.id
    and a.game_id = g.id
    and a.question_id = g.current_question_id
    and a.points > 0;

  if g.mode = 'team' then
    update public.teams t set score = t.score + tp.pts
    from private.team_points(g.id, g.current_question_id) tp
    where t.id = tp.team_id;
  end if;

  update public.games set
    phase = 'reveal',
    answers_close_at = least(answers_close_at, clock_timestamp()),
    proof_started_at = null,
    reveal = private.build_reveal(g, q)
  where id = g.id
  returning * into g;
  return g;
end;
$$;

-- Plays the proof clip on every screen, two seconds from now.
create function public.show_proof(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  g := private.host_game(p_game_id);
  if g.phase <> 'reveal' or jsonb_typeof(g.reveal -> 'proof') is distinct from 'object' then
    raise exception 'NO_PROOF';
  end if;
  update public.games set proof_started_at = clock_timestamp() + interval '2 seconds'
  where id = g.id
  returning * into g;
  return g;
end;
$$;

create function public.show_leaderboard(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  g := private.host_game(p_game_id);
  if g.phase not in ('reveal', 'leaderboard') then
    raise exception 'BAD_PHASE';
  end if;
  update public.games set phase = 'leaderboard' where id = g.id returning * into g;
  return g;
end;
$$;

create function public.show_podium(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  g := private.host_game(p_game_id);
  if g.phase not in ('reveal', 'leaderboard', 'podium') then
    raise exception 'BAD_PHASE';
  end if;
  update public.games set phase = 'podium', next_media = null where id = g.id returning * into g;
  return g;
end;
$$;

create function public.end_game(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  g := private.host_game(p_game_id);
  update public.games set phase = 'ended', next_media = null where id = g.id returning * into g;
  return g;
end;
$$;

-- Undoes the last step of the game, one step at a time:
--   ended > podium > leaderboard > reveal > question (answers closed, points
--   taken back) > the step before that question (its answers are deleted).
create function public.go_back(p_game_id uuid) returns public.games
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games;
  q public.questions;
  v_idx integer;
begin
  g := private.host_game(p_game_id);

  case g.phase
  when 'ended' then
    update public.games set phase = 'podium' where id = g.id returning * into g;

  when 'podium' then
    update public.games set
      phase = 'leaderboard',
      next_media = private.question_media(
        (select x from public.questions x where x.id = g.question_ids[g.current_index + 2])
      )
    where id = g.id
    returning * into g;

  when 'leaderboard' then
    update public.games set phase = 'reveal' where id = g.id returning * into g;

  when 'reveal' then
    -- Take this question's points back; revealing again gives them again.
    update public.players p set score = p.score - a.points
    from public.answers a
    where a.player_id = p.id
      and a.game_id = g.id
      and a.question_id = g.current_question_id
      and a.points > 0;
    if g.mode = 'team' then
      update public.teams t set score = t.score - (g.reveal -> 'team_points' ->> t.id::text)::integer
      where t.game_id = g.id and g.reveal -> 'team_points' ? t.id::text;
    end if;
    update public.games set phase = 'question', reveal = null, proof_started_at = null
    where id = g.id
    returning * into g;

  when 'question' then
    -- Cancel the question as if it had never started.
    delete from public.answers where game_id = g.id and question_id = g.current_question_id;

    -- The question before it that still exists, if any.
    v_idx := g.current_index;
    loop
      v_idx := v_idx - 1;
      exit when v_idx < 0;
      select * into q from public.questions where id = g.question_ids[v_idx + 1];
      exit when found;
    end loop;

    if v_idx < 0 then
      update public.games set
        phase = 'lobby',
        current_index = -1,
        current_question_id = null,
        current_question = null,
        starts_at = null,
        answers_open_at = null,
        answers_close_at = null,
        reveal = null,
        answered_count = 0,
        next_media = private.question_media(
          (select x from public.questions x where x.id = g.question_ids[1])
        )
      where id = g.id
      returning * into g;
    else
      update public.games set
        phase = 'reveal',
        current_index = v_idx,
        current_question_id = q.id,
        current_question = private.public_question(q, v_idx, cardinality(g.question_ids)),
        next_media = private.question_media(
          (select x from public.questions x where x.id = g.question_ids[v_idx + 2])
        ),
        answered_count = (select count(*) from public.answers a where a.game_id = g.id and a.question_id = q.id),
        reveal = private.build_reveal(g, q)
      where id = g.id
      returning * into g;
    end if;

  else
    raise exception 'BAD_PHASE';
  end case;
  return g;
end;
$$;

create function public.kick_player(p_player_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game_id uuid;
begin
  select game_id into v_game_id from public.players where id = p_player_id;
  if not found then
    raise exception 'PLAYER_NOT_FOUND';
  end if;
  perform private.host_game(v_game_id);
  update public.players set is_kicked = true where id = p_player_id;
end;
$$;

create function public.reorder_questions(p_quiz_id uuid, p_ids uuid[]) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.quizzes where id = p_quiz_id and owner_id = auth.uid()
  ) or not public.is_admin() then
    raise exception 'QUIZ_NOT_FOUND';
  end if;
  update public.questions q set position = x.ord
  from unnest(p_ids) with ordinality as x (id, ord)
  where q.id = x.id and q.quiz_id = p_quiz_id;
end;
$$;

-- Players ======================================================================

-- What a player sees before joining; null when no open game has this PIN.
create function public.peek_game(p_pin text) returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  g public.games := private.game_by_pin(p_pin);
begin
  if g.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'id', g.id,
    'title', g.title,
    'mode', g.mode,
    'phase', g.phase,
    'taken_avatars', (
      select coalesce(jsonb_agg(p.avatar), '[]'::jsonb)
      from public.players p
      where p.game_id = g.id and not p.is_kicked and p.user_id is distinct from auth.uid()
    )
  );
end;
$$;

-- Joins a game, or updates the caller's nickname and avatar when they are
-- already in it (a refreshed page joins back as the same player). A wrong PIN
-- gives an empty row. An avatar belongs to one player per game.
create function public.join_game(p_pin text, p_nickname text, p_avatar text default '🙂')
returns public.players
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.games := private.game_by_pin(p_pin);
  v_player public.players;
  v_nick text := btrim(coalesce(p_nickname, ''));
  v_avatar text := coalesce(nullif(btrim(p_avatar), ''), '🙂');
begin
  if g.id is null then
    return null;
  end if;
  if char_length(v_nick) not between 1 and 20 then
    raise exception 'BAD_NICKNAME';
  end if;
  if char_length(v_avatar) > 32 then
    v_avatar := '🙂';
  end if;

  select * into v_player from public.players where game_id = g.id and user_id = auth.uid();
  if found and v_player.is_kicked then
    raise exception 'KICKED';
  end if;
  if exists (
    select 1 from public.players
    where game_id = g.id and lower(nickname) = lower(v_nick)
      and id is distinct from v_player.id
  ) then
    raise exception 'NICKNAME_TAKEN';
  end if;
  if exists (
    select 1 from public.players
    where game_id = g.id and avatar = v_avatar and not is_kicked
      and id is distinct from v_player.id
  ) then
    raise exception 'AVATAR_TAKEN';
  end if;

  if v_player.id is not null then
    update public.players set nickname = v_nick, avatar = v_avatar
    where id = v_player.id
    returning * into v_player;
    return v_player;
  end if;

  if (select count(*) from public.players where game_id = g.id) >= 200 then
    raise exception 'GAME_FULL';
  end if;
  insert into public.players (game_id, user_id, nickname, avatar, team_id)
  values (
    g.id, auth.uid(), v_nick, v_avatar,
    case when g.mode = 'team' and g.phase <> 'lobby' then private.smallest_team(g.id) end
  )
  returning * into v_player;
  return v_player;
end;
$$;

create function public.set_my_team(p_game_id uuid, p_team_id uuid) returns public.players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player public.players;
begin
  if not exists (select 1 from public.games where id = p_game_id and phase = 'lobby') then
    raise exception 'BAD_PHASE';
  end if;
  if p_team_id is not null
     and not exists (select 1 from public.teams where id = p_team_id and game_id = p_game_id) then
    raise exception 'TEAM_NOT_FOUND';
  end if;
  update public.players set team_id = p_team_id
  where game_id = p_game_id and user_id = auth.uid() and not is_kicked
  returning * into v_player;
  if not found then
    raise exception 'NOT_IN_GAME';
  end if;
  return v_player;
end;
$$;

create function public.submit_answer(p_game_id uuid, p_option integer) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Taken before waiting on the row lock, so a busy moment costs nobody points.
  v_now timestamptz := clock_timestamp();
  g public.games;
  q public.questions;
  v_player public.players;
  v_ms integer;
  v_correct boolean;
  v_points integer;
  v_active integer;
begin
  select * into v_player from public.players where game_id = p_game_id and user_id = auth.uid();
  if not found or v_player.is_kicked then
    raise exception 'NOT_IN_GAME';
  end if;
  select * into g from public.games where id = p_game_id for update;
  if g.phase <> 'question' then
    raise exception 'NOT_ACCEPTING';
  end if;
  if v_now < g.answers_open_at then
    raise exception 'TOO_EARLY';
  end if;
  if v_now > g.answers_close_at then
    raise exception 'TIME_UP';
  end if;
  select * into q from public.questions where id = g.current_question_id;
  if not found then
    raise exception 'NOT_ACCEPTING';
  end if;
  if p_option is null or p_option < 0 or p_option >= jsonb_array_length(q.options) then
    raise exception 'BAD_OPTION';
  end if;

  v_ms := greatest(0, floor(extract(epoch from (v_now - g.answers_open_at)) * 1000))::integer;
  v_correct := p_option = q.correct_index;
  v_points := case when v_correct then public.answer_points(v_ms, q.time_limit_sec * 1000) else 0 end;

  insert into public.answers (game_id, question_id, player_id, option_index, answered_at, response_ms, is_correct, points)
  values (g.id, q.id, v_player.id, p_option, v_now, v_ms, v_correct, v_points)
  on conflict (game_id, question_id, player_id) do nothing;
  if not found then
    raise exception 'ALREADY_ANSWERED';
  end if;

  -- Everyone answered: close the question now.
  select count(*) into v_active from public.players where game_id = g.id and not is_kicked;
  update public.games set
    answered_count = answered_count + 1,
    answers_close_at = case
      when answered_count + 1 >= v_active then least(answers_close_at, v_now)
      else answers_close_at
    end
  where id = g.id;

  return jsonb_build_object('accepted', true, 'response_ms', v_ms);
end;
$$;

-- All avatars, photos included, for whoever has the PIN or already plays.
create function public.list_avatars(p_pin text) returns setof public.avatars
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  g public.games;
begin
  if not exists (
    select 1 from public.players p join public.games pg on pg.id = p.game_id
    where p.user_id = auth.uid() and not p.is_kicked and pg.pin = btrim(p_pin)
  ) then
    g := private.game_by_pin(p_pin);
    if g.id is null then
      return;
    end if;
  end if;
  return query select a.* from public.avatars a order by a.position, a.created_at;
end;
$$;

-- A player's own photo, cropped and shrunk in the browser to a small JPEG.
create function public.add_photo_avatar(p_label text, p_image text) returns public.avatars
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_label text := left(btrim(coalesce(p_label, '')), 40);
  a public.avatars;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  if p_image is null
    or p_image !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'
    or length(p_image) > 120000 then
    raise exception 'BAD_PHOTO';
  end if;
  if (select count(*) from public.avatars where uploaded_by = v_uid) >= 5 then
    raise exception 'TOO_MANY_PHOTOS';
  end if;

  insert into public.avatars (id, label, image_url, position, uploaded_by)
  values (
    'photo-' || substr(md5(random()::text || clock_timestamp()::text), 1, 10),
    case when v_label = '' then 'Photo' else v_label end,
    p_image,
    coalesce((select max(position) from public.avatars), 0) + 1,
    v_uid
  )
  returning * into a;
  return a;
end;
$$;

-- Setting up ===================================================================

-- For the app's /setup page: is the database installed, and is there a host?
create function public.setup_status() returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('installed', true, 'host', exists (select 1 from private.admins))
$$;

-- Makes an account a host. Only works here, in the SQL Editor:
--   select private.add_host('you@example.com');
create function private.add_host(p_email text) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if not found then
    return 'No account has this e-mail. Add it first: Authentication > Users > Add user.';
  end if;
  insert into private.admins (user_id) values (v_id) on conflict do nothing;
  return 'Ready. Host: ' || btrim(p_email);
end;
$$;

-- What the app ships with; the host can change both lists in the app.
insert into public.avatars (id, label, image_url, position) values
  ('fox', 'Fox', '/avatars/fox.svg', 1),
  ('panda', 'Panda', '/avatars/panda.svg', 2),
  ('frog', 'Frog', '/avatars/frog.svg', 3),
  ('owl', 'Owl', '/avatars/owl.svg', 4),
  ('koala', 'Koala', '/avatars/koala.svg', 5),
  ('duck', 'Duck', '/avatars/duck.svg', 6),
  ('cat', 'Cat', '/avatars/cat.svg', 7),
  ('penguin', 'Penguin', '/avatars/penguin.svg', 8),
  ('lion', 'Lion', '/avatars/lion.svg', 9),
  ('rabbit', 'Rabbit', '/avatars/rabbit.svg', 10),
  ('bear', 'Bear', '/avatars/bear.svg', 11),
  ('pig', 'Pig', '/avatars/pig.svg', 12),
  ('monkey', 'Monkey', '/avatars/monkey.svg', 13),
  ('mouse', 'Mouse', '/avatars/mouse.svg', 14),
  ('tiger', 'Tiger', '/avatars/tiger.svg', 15),
  ('hedgehog', 'Hedgehog', '/avatars/hedgehog.svg', 16);

insert into public.stickers (kind, label, image_url, position) values
  ('correct', 'Bullseye', '/stickers/bullseye.svg', 1),
  ('correct', 'On fire', '/stickers/fire.svg', 2),
  ('correct', 'Trophy', '/stickers/trophy.svg', 3),
  ('any', 'Popcorn', '/stickers/popcorn.svg', 4),
  ('wrong', 'Oops', '/stickers/oops.svg', 5),
  ('wrong', 'Rain cloud', '/stickers/cloud.svg', 6);

-- Nothing is open unless it is listed here. Players sign in anonymously, which
-- makes them "authenticated" too; requests without any session get nothing.
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke all on public.quizzes, public.questions, public.games, public.teams, public.players, public.answers, public.avatars, public.stickers, public.feedback from anon, authenticated;
revoke execute on function
  public.is_admin(),
  public.is_game_host(uuid),
  public.is_game_player(uuid),
  public.touch_updated_at(),
  public.answer_points(integer, integer),
  public.server_now(),
  public.create_game(uuid, public.game_mode),
  public.set_game_mode(uuid, public.game_mode),
  public.start_question(uuid),
  public.close_answers(uuid),
  public.reveal_question(uuid),
  public.show_proof(uuid),
  public.show_leaderboard(uuid),
  public.show_podium(uuid),
  public.end_game(uuid),
  public.go_back(uuid),
  public.kick_player(uuid),
  public.reorder_questions(uuid, uuid[]),
  public.peek_game(text),
  public.join_game(text, text, text),
  public.set_my_team(uuid, uuid),
  public.submit_answer(uuid, integer),
  public.list_avatars(text),
  public.add_photo_avatar(text, text),
  public.setup_status()
  from public, anon;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.quizzes, public.questions, public.teams, public.avatars, public.stickers, public.feedback to authenticated;
grant select, delete on public.games to authenticated;
grant select on public.players, public.answers to authenticated;
grant execute on function
  public.is_admin(),
  public.is_game_host(uuid),
  public.is_game_player(uuid),
  public.touch_updated_at(),
  public.answer_points(integer, integer),
  public.server_now(),
  public.create_game(uuid, public.game_mode),
  public.set_game_mode(uuid, public.game_mode),
  public.start_question(uuid),
  public.close_answers(uuid),
  public.reveal_question(uuid),
  public.show_proof(uuid),
  public.show_leaderboard(uuid),
  public.show_podium(uuid),
  public.end_game(uuid),
  public.go_back(uuid),
  public.kick_player(uuid),
  public.reorder_questions(uuid, uuid[]),
  public.peek_game(text),
  public.join_game(text, text, text),
  public.set_my_team(uuid, uuid),
  public.submit_answer(uuid, integer),
  public.list_avatars(text),
  public.add_photo_avatar(text, text),
  public.setup_status()
  to authenticated;
-- Two yes-or-no answers for the app's own /setup page, which nobody is signed in to.
grant usage on schema public to anon;
grant execute on function public.setup_status() to anon;

-- On a new project the only account is yours, so it becomes the host. With more
-- than one account the choice is left to you (see the result below).
insert into private.admins (user_id)
select id from auth.users
where nullif(email, '') is not null
  and (select count(*) from auth.users where nullif(email, '') is not null) = 1;

commit;

select coalesce(
  (select 'Ready. Host: ' || string_agg(u.email, ', ') from private.admins a join auth.users u on u.id = a.user_id),
  'Installed, but there is no host yet. Add your account under Authentication > Users, then run: select private.add_host(''you@example.com'');'
) as quiz_night;
