-- Privacy-safe landing-page CTA counts for a later product review.
--
-- This records only two aggregate numbers: clicks on the hero CTA and clicks
-- on the matching CTA near the bottom of the page. There is deliberately no
-- visitor row, user/session id, timestamp history, referrer, user agent, IP,
-- or other dimension that could become a browsing profile. The landing page
-- reaches the increment through a plain server-side redirect route, with no
-- client analytics code.
--
-- Reads follow Mission Control's existing pattern (0068): the table has RLS
-- with no policies, and both functions are service-role-only. The public can
-- reach the app's narrow redirect route, but cannot call either RPC or read
-- the counter directly.

create table public.ops_landing_cta_clicks (
  singleton boolean primary key default true check (singleton),
  hero_clicks bigint not null default 0 check (hero_clicks >= 0),
  closing_clicks bigint not null default 0 check (closing_clicks >= 0)
);

insert into public.ops_landing_cta_clicks (singleton) values (true);

alter table public.ops_landing_cta_clicks enable row level security;
revoke all on table public.ops_landing_cta_clicks from public, anon, authenticated;

create function public.increment_landing_cta_click(p_placement text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_placement not in ('hero', 'closing') then
    raise exception 'Unknown landing CTA placement';
  end if;

  update ops_landing_cta_clicks
  set hero_clicks = hero_clicks + case when p_placement = 'hero' then 1 else 0 end,
      closing_clicks = closing_clicks + case when p_placement = 'closing' then 1 else 0 end
  where singleton;
end;
$$;

create function public.ops_landing_cta_metrics()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'hero', hero_clicks,
    'closing', closing_clicks,
    'total', hero_clicks + closing_clicks
  )
  from ops_landing_cta_clicks
  where singleton
$$;

-- Supabase's default function privileges include explicit anon/authenticated
-- grants as well as PUBLIC, so revoke every untrusted role by name.
revoke all on function public.increment_landing_cta_click(text) from public, anon, authenticated;
revoke all on function public.ops_landing_cta_metrics() from public, anon, authenticated;
grant execute on function public.increment_landing_cta_click(text) to service_role;
grant execute on function public.ops_landing_cta_metrics() to service_role;
