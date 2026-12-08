-- Captain decision (2026-08-02, adversarial UX audit F-04, returning-organizer
-- persona): clone_trip carries crew, lists, and open next-time notes forward,
-- but reset every claim outright — a returning organizer had to re-enter every
-- commitment from scratch even when the same crew was doing the same trip
-- again. Captain chose: carry last year's commitments forward as pencilled-in
-- provisional claims that still count as open gaps until someone reconfirms
-- them.
--
-- `item_claims.kind` is a two-value enum (assigned/offer) with real meaning
-- elsewhere (AGENTS.md "Claiming has two flavours", `convert_claim_kind`,
-- migration 0110) — this is deliberately NOT a third kind. A provisional claim
-- is a real `assigned`-kind claim row, just flagged as carried-over-and-
-- unconfirmed; `provisional = false` is the ordinary, unflagged case every
-- existing claim already satisfies via the column default.
alter table item_claims
  add column provisional boolean not null default false;
