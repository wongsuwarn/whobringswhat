-- One-time correction for rows created by the add_my_gear bug fixed in
-- 0050: times_brought only ever increments via set_item_status's packed
-- flow, and that flow always sets last_trip_id alongside it — so any row
-- with last_trip_id still null got its times_brought from the old
-- column-default bug, never from an actual pack. Safe to zero those out;
-- anything with a real last_trip_id is untouched.

update person_gear
set times_brought = 0
where last_trip_id is null and times_brought > 0;
