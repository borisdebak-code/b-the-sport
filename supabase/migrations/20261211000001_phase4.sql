-- Faza 4: nadzor izvora, oznaka "Vruće", HNL hub (vijesti + tablica), engleski bez prijevoda,
-- povratak isključenih portala preko Google News RSS-a, HNL rezultati preko ESPN-a.

-- ---------------------------------------------------------------------------
-- 1. Nadzor izvora
-- ---------------------------------------------------------------------------
-- A source is "silent" when nothing new arrived for longer than its threshold
-- (portals post many times a day; social accounts and YouTube channels less often).
create or replace function public.source_health()
returns table (
  id              bigint,
  name            text,
  kind            text,
  network         text,
  region          text,
  last_item_at    timestamptz,   -- newest stored article / post from this source
  last_fetched_at timestamptz,   -- last successful fetch
  last_error      text,
  status          text           -- 'ok' | 'tih' (nothing new for too long) | 'greska' (fetch fails)
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.id, s.name, s.kind, s.network, s.region,
         li.last_item_at,
         s.last_fetched_at,
         s.last_error,
         case
           when s.last_error is not null then 'greska'
           when li.last_item_at is null
             or li.last_item_at < now() - case when s.kind = 'portal' and s.network in ('rss', 'html') then interval '6 hours'
                                               else interval '72 hours' end
             then 'tih'
           else 'ok'
         end
  from public.sources s
  left join lateral (
    select max(i.fetched_at) as last_item_at from public.items i where i.source_id = s.id
  ) li on true
  where s.enabled
  order by case when s.last_error is not null then 0 else 1 end, li.last_item_at nulls first, s.name
$$;
grant execute on function public.source_health() to anon, authenticated;

-- When did the ingest function last run successfully (any source)?
create or replace function public.ingest_last_run()
returns timestamptz
language sql
stable
security invoker
set search_path = ''
as $$
  select max(last_fetched_at) from public.sources where enabled
$$;
grant execute on function public.ingest_last_run() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. HNL: competition entity, the clubs that were missing, retagging of recent items
-- ---------------------------------------------------------------------------
alter table public.entities drop constraint if exists entities_kind_check;
alter table public.entities add constraint entities_kind_check
  check (kind in ('athlete', 'club', 'national_team', 'competition'));
alter table public.entities add column if not exists competition text;  -- 'hnl' for HNL clubs

update public.entities set competition = 'hnl'
 where name in ('GNK Dinamo', 'HNK Hajduk', 'HNK Rijeka', 'NK Osijek');

insert into public.entities (name, kind, sport, aliases, croat_abroad, team_names, competition)
select v.name, v.kind, 'nogomet', v.aliases, false, v.team_names, 'hnl'
from (values
  ('SuperSport HNL',   'competition', '{hnl,"supersport hnl","prva hnl"}'::text[], '{}'::text[]),
  ('NK Varaždin',      'club', '{"nk varazdin",varazdinci,varazdinaca}'::text[],  '{"NK Varazdin","Varazdin","NK Varaždin"}'::text[]),
  ('NK Lokomotiva',    'club', '{lokomotiva,lokomotive,lokomotivi,lokosi}'::text[], '{"Lokomotiva Zagreb","NK Lokomotiva","Lokomotiva"}'::text[]),
  ('NK Slaven Belupo', 'club', '{"slaven belupo",koprivnicanci}'::text[],        '{"Slaven Belupo","NK Slaven Belupo"}'::text[]),
  ('NK Istra 1961',    'club', '{"istra 1961",istrani,"nk istra"}'::text[],       '{"Istra 1961","NK Istra 1961"}'::text[]),
  ('HNK Gorica',       'club', '{"hnk gorica",goricani,"gorica"}'::text[],        '{"HNK Gorica","Gorica"}'::text[]),
  ('HNK Vukovar 1991', 'club', '{"vukovar 1991","hnk vukovar"}'::text[],          '{"Vukovar 1991","HNK Vukovar 1991"}'::text[])
) as v(name, kind, aliases, team_names)
where not exists (select 1 from public.entities e where e.name = v.name);

-- ESPN spells the big four differently from API-Sports; favourites match either name.
update public.entities set team_names = team_names || '{"Hajduk Split"}' where name = 'HNK Hajduk' and not 'Hajduk Split' = any(team_names);
update public.entities set team_names = team_names || '{"Rijeka"}'       where name = 'HNK Rijeka' and not 'Rijeka' = any(team_names);
update public.entities set team_names = team_names || '{"Osijek"}'       where name = 'NK Osijek'  and not 'Osijek' = any(team_names);

create or replace view public.followable_entities
with (security_invoker = true) as
  select id, name, kind, sport, team_names, competition from public.entities;
grant select on public.followable_entities to anon, authenticated;

-- Tag the last 30 days with the new HNL entities (same matching as tag_entities).
insert into public.item_entities (item_id, entity_id)
select i.id, e.id
from public.items i
join public.entities e on e.competition = 'hnl'
where i.sport in ('nogomet', 'ostalo')
  and exists (
    select 1 from unnest(e.aliases) a
    where ' ' || public.normalize_title(coalesce(i.title_hr, i.title) || ' ' || coalesce(i.summary_hr, i.summary, '')) || ' '
          like '% ' || a || '%'
  )
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 3. HNL results from ESPN (API-Sports is switched off) and league tables
-- ---------------------------------------------------------------------------
alter table public.result_leagues add column if not exists standings boolean not null default false;
update public.result_leagues set provider = 'espn', espn_code = 'cro.1', standings = true
 where sport = 'nogomet' and league_id = 210;

create table if not exists public.standings (
  sport         text not null,
  league_id     integer not null,
  position      integer not null,
  team          text not null,
  team_logo     text,
  played        integer,
  won           integer,
  drawn         integer,
  lost          integer,
  goals_for     integer,
  goals_against integer,
  goal_diff     integer,
  points        integer,
  updated_at    timestamptz not null default now(),
  primary key (sport, league_id, position)
);
alter table public.standings enable row level security;
create policy "read standings" on public.standings for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------------
-- 4. Excluded portals come back through Google News RSS (headlines + link to the article)
-- ---------------------------------------------------------------------------
delete from public.source_feeds
 where source_id in (select id from public.sources
                      where slug in ('sportnet', 'goal', 'bild-sport', 'mozzart-sport', 'sportsport-ba', 'cdm-sport'));
update public.sources s
   set network = 'rss', enabled = true, verified = false, last_error = null, item_url_filter = null, link_pattern = null,
       feed_url = 'https://news.google.com/rss/search?q=' || v.q || '&' || v.edition
  from (values
    ('sportnet',      'site:sportnet.rtl.hr+when:2d',  'hl=hr&gl=HR&ceid=HR:hr'),
    ('mozzart-sport', 'site:mozzartsport.com+when:2d', 'hl=hr&gl=HR&ceid=HR:hr'),
    ('sportsport-ba', 'site:sportsport.ba+when:2d',    'hl=hr&gl=HR&ceid=HR:hr'),
    ('cdm-sport',     'site:cdm.me/sport+when:2d',     'hl=hr&gl=HR&ceid=HR:hr'),
    ('goal',          'site:goal.com/en+when:2d',      'hl=en-US&gl=US&ceid=US:en'),
    ('bild-sport',    'site:bild.de/sport+when:2d',    'hl=de&gl=DE&ceid=DE:de')
  ) as v(slug, q, edition)
 where s.slug = v.slug;

-- ---------------------------------------------------------------------------
-- 5. get_feed: adds "hot" (4 or more different sources on the story within the last hour)
-- ---------------------------------------------------------------------------
drop function if exists public.get_feed(text, text, text[], boolean, text, bigint[], timestamptz, integer, bigint[], boolean, text, integer);
create or replace function public.get_feed(
  p_kind text,
  p_region text default null,
  p_sports text[] default null,
  p_croats_abroad boolean default false,
  p_network text default null,
  p_hidden_sources bigint[] default '{}',
  p_before timestamptz default null,
  p_limit integer default 30,
  p_entity_ids bigint[] default null,
  p_transfers boolean default false,
  p_search text default null,
  p_min_reliability integer default null
)
returns table (
  cluster_id   bigint,
  updated_at   timestamptz,
  sport        text,
  item_id      bigint,
  title        text,
  summary      text,
  translated   boolean,
  original_title text,
  url          text,
  image_url    text,
  published_at timestamptz,
  source_name  text,
  source_network text,
  source_count integer,
  others       jsonb,
  source_reliability integer,
  transfer_stage text,
  hot          boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with terms as (
    select array_remove(string_to_array(public.normalize_title(p_search), ' '), '') as words
  ),
  matching as (
    select i.*, s.name as source_name, s.network as source_network, s.reliability as source_reliability,
           row_number() over (partition by i.cluster_id order by s.reliability asc, s.region = 'hr' desc, i.published_at asc) as rn
    from public.items i
    join public.sources s on s.id = i.source_id
    cross join terms t
    where (p_kind is null or s.kind = p_kind)
      and s.enabled
      and i.cluster_id is not null
      and not (s.id = any (p_hidden_sources))
      and (p_region is null or s.region = p_region)
      and (p_sports is null or i.sport = any (p_sports))
      and (not p_croats_abroad or i.croats_abroad)
      and (p_network is null or s.network = p_network)
      and (not p_transfers or i.is_transfer)
      and (p_min_reliability is null or s.reliability <= p_min_reliability)
      and (p_entity_ids is null or exists (
            select 1 from public.item_entities ie where ie.item_id = i.id and ie.entity_id = any (p_entity_ids)))
      and (p_search is null or coalesce(cardinality(t.words), 0) = 0 or not exists (
            select 1 from unnest(t.words) w
            where position(w in (i.title_norm || ' ' || public.normalize_title(i.title))) = 0))
      and (p_before is null or i.published_at < p_before)
      and i.published_at > now() - interval '30 days'
  ),
  leads as (
    select * from matching where rn = 1
    order by published_at desc
    limit least(greatest(p_limit, 1), 100)
  )
  select l.cluster_id,
         c.updated_at,
         l.sport,
         l.id,
         coalesce(l.title_hr, l.title),
         coalesce(l.summary_hr, l.summary),
         l.title_hr is not null,
         l.title,
         l.url,
         l.image_url,
         l.published_at,
         l.source_name,
         l.source_network,
         (select count(*)::int from public.items x where x.cluster_id = l.cluster_id),
         coalesce((
           select jsonb_agg(jsonb_build_object('name', s2.name, 'url', x2.url, 'title', coalesce(x2.title_hr, x2.title)) order by x2.published_at)
           from public.items x2
           join public.sources s2 on s2.id = x2.source_id
           where x2.cluster_id = l.cluster_id and x2.id <> l.id
         ), '[]'::jsonb),
         l.source_reliability::int,
         l.transfer_stage,
         (select count(distinct x3.source_id) from public.items x3
           where x3.cluster_id = l.cluster_id and x3.published_at > now() - interval '60 minutes') >= 4
  from leads l
  join public.clusters c on c.id = l.cluster_id
  order by l.published_at desc
$$;
