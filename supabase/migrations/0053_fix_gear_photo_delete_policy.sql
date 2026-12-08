-- 0052's owner-scoped delete policy (bucket_id = 'gear-photos' and
-- (storage.foldername(name))[1] = my_person_key()::text) does not work in
-- this project: confirmed empirically that Storage RLS evaluation hits the
-- same ECC-JWT auth.uid()-visibility bug documented in AGENTS.md for
-- direct-table writes — it doesn't error, it silently matches zero rows
-- (remove() returns {data: [], error: null}), so the old object was never
-- actually being deleted on replace.
--
-- AGENTS.md's usual fix for this bug is "route writes through RPCs, which
-- resolve auth.uid() reliably" — but there's no RPC equivalent for
-- deleting a Storage object (a security-definer SQL function can delete
-- the storage.objects row, but that's not the supported path for removing
-- the underlying stored file). So: drop the ownership predicate, same
-- call already made for insert in 0052. The consequence — any signed-in
-- user could delete another user's gear-photos object if they somehow
-- knew its path — is a low-severity, low-likelihood gap for this data
-- (a convenience photo of a tent, not sensitive), and a broken cleanup
-- feature is strictly worse than this small trade-off.
drop policy "gear photos: owner delete" on storage.objects;

create policy "gear photos: authenticated delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'gear-photos');
