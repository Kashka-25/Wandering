-- Bookings on the map (ADR 0020): a booking's From and To may carry coordinates, in pairs and in
-- range; anything else is still refused.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

select ok(private.valid_expedition_bookings(jsonb_build_array(jsonb_build_object(
  'id', 'b1', 'kind', 'flight', 'status', 'booked', 'title', 'Lisbon → Abu Dhabi',
  'origin', 'Lisbon (LIS)', 'origin_lat', 38.7813, 'origin_lng', -9.1359,
  'destination', 'Abu Dhabi (AUH)', 'destination_lat', 24.441, 'destination_lng', 54.6492))),
  'a booking with both ends on the map is accepted');

select ok(private.valid_expedition_bookings(jsonb_build_array(jsonb_build_object(
  'id', 'b1', 'kind', 'stay', 'status', 'idea', 'title', 'Guesthouse'))),
  'a booking without coordinates is still accepted');

select ok(not private.valid_expedition_bookings(jsonb_build_array(jsonb_build_object(
  'id', 'b1', 'kind', 'flight', 'status', 'booked', 'title', 'x', 'origin_lat', 38.7))),
  'a latitude without its longitude is refused');

select ok(not private.valid_expedition_bookings(jsonb_build_array(jsonb_build_object(
  'id', 'b1', 'kind', 'flight', 'status', 'booked', 'title', 'x',
  'destination_lat', 91, 'destination_lng', 0))),
  'an out-of-range latitude is refused');

select ok(not private.valid_expedition_bookings(jsonb_build_array(jsonb_build_object(
  'id', 'b1', 'kind', 'flight', 'status', 'booked', 'title', 'x',
  'origin_lat', '38.7', 'origin_lng', '-9.1'))),
  'coordinates must be numbers, not text');

select ok(not private.valid_expedition_bookings(jsonb_build_array(jsonb_build_object(
  'id', 'b1', 'kind', 'flight', 'status', 'booked', 'title', 'x', 'origin_point', 'here'))),
  'unknown keys are still refused');

select * from finish();
rollback;
