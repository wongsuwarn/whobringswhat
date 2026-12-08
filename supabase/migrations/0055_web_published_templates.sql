-- Public, indexable packing-list pages (/lists/[slug]) — roadmap item #2.
--
-- Reaching the open web is a NEW, separate, explicit step, distinct from
-- 0044's in-app publish. `visibility = 'public'` only ever meant "visible to
-- other signed-in users of the app"; "indexed on Google, readable by anyone,
-- no account needed" is a materially bigger audience that deserves its own
-- informed decision from the owner — so a template that's already public
-- in-app does NOT automatically get a slug. `published_to_web_at` is the
-- one and only gate the anon reads below check; they never key off
-- `visibility`.

alter table list_templates
  add column slug text,
  add column published_to_web_at timestamptz;

create unique index list_templates_slug_key
  on list_templates (slug) where slug is not null;

-- Owner-only, and only after the template is already public in-app. The slug
-- is minted once and never overwritten — a rename must not move a URL that
-- search engines and backlinks already point at. Collision comfort comes from
-- the gen_random_uuid() suffix, same tier as share_token's raw-uuid approach.
create function public.publish_template_to_web(p_template_id uuid)
returns list_templates
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_template list_templates;
  v_slug text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_template from list_templates where id = p_template_id;
  if not found then raise exception 'template not found'; end if;
  if v_template.owner_user_id is distinct from v_uid then
    raise exception 'not authorized';
  end if;
  if v_template.visibility <> 'public' then
    raise exception 'publish it in the app first';
  end if;

  if v_template.slug is null then
    v_slug := trim(both '-' from
      lower(regexp_replace(v_template.name, '[^a-zA-Z0-9]+', '-', 'g')));
    if v_slug = '' then v_slug := 'list'; end if;
    v_slug := v_slug || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8);
    update list_templates set slug = v_slug where id = p_template_id;
  end if;

  update list_templates
  set published_to_web_at = now()
  where id = p_template_id
  returning * into v_template;

  return v_template;
end;
$$;

grant execute on function public.publish_template_to_web(uuid) to authenticated;

-- Anon reads, modeled on preview_trip_by_token (0008). Field discipline is
-- privacy-load-bearing: owner_user_id, source_list_id, errata (frozen
-- next-time notes can carry personal remarks) and trip_location (free-text
-- whereabouts on a Google-indexed page) are deliberately absent.
create function public.preview_template_by_slug(p_slug text)
returns json
language sql
security definer
set search_path = public
stable
as $$
  select json_build_object(
    'id', t.id,
    'slug', t.slug,
    'name', t.name,
    'description', t.description,
    'fork_count', t.fork_count,
    'trip_headcount', t.trip_headcount,
    'trip_nights', t.trip_nights,
    'trip_season', t.trip_season,
    'published_at', t.published_at,
    'published_to_web_at', t.published_to_web_at,
    'items', coalesce((
      select json_agg(json_build_object(
        'id', i.id, 'name', i.name, 'category', i.category,
        'quantity_needed', i.quantity_needed, 'notes', i.notes,
        'pack_last', i.pack_last, 'sort_order', i.sort_order
      ) order by i.sort_order)
      from template_items i where i.template_id = t.id
    ), '[]'::json)
  )
  from list_templates t
  where t.slug = p_slug and t.published_to_web_at is not null;
$$;

grant execute on function public.preview_template_by_slug(text) to anon, authenticated;

create function public.list_web_published_template_slugs()
returns table(slug text, published_to_web_at timestamptz)
language sql
security definer
set search_path = public
stable
as $$
  select slug, published_to_web_at from list_templates
  where published_to_web_at is not null;
$$;

grant execute on function public.list_web_published_template_slugs() to anon;
