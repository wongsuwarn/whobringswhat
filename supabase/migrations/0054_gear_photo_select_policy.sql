-- 0053 loosened the delete policy suspecting the ECC-JWT auth.uid()
-- bug — but the real cause, confirmed by directly testing both a raw
-- SELECT (returned zero rows) and the actual remove() call (returned
-- {data: [], error: null}) against a known-existing object, was simpler:
-- storage.objects had no SELECT policy at all for `authenticated`. A
-- public bucket only exempts the anonymous *file-serving* endpoint from
-- RLS (that's how <img src> works with no auth) — it does not grant an
-- authenticated session visibility into the objects table itself, which
-- is what remove()/list() query first to find what to act on. Without a
-- SELECT policy, that lookup silently sees nothing to delete, regardless
-- of what the DELETE policy would have allowed.
--
-- Add the missing SELECT policy, and restore delete's ownership check —
-- 0053's bucket-wide delete was a defense against the wrong diagnosis and
-- is no longer needed now that the actual root cause is fixed.
create policy "gear photos: authenticated select"
  on storage.objects for select to authenticated
  using (bucket_id = 'gear-photos');

drop policy "gear photos: authenticated delete" on storage.objects;

create policy "gear photos: owner delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'gear-photos'
    and (storage.foldername(name))[1] = my_person_key()::text
  );
