# ADR 0018 — Bookings inside the expedition, ticket files as their own synced records

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

Travellers plan a trip as a chain of legs and stays: Lisbon → Mumbai on Etihad, a guesthouse in
Bali, Bali → Melbourne on Qantas. For each one they want to see at a glance whether it is still an
idea, still to book, or booked, and they want the e-ticket or confirmation to hand. Expeditions
(ADR 0013) already hold the itinerary, checklist and budget, but had nowhere to keep bookings or files.

Tickets are sensitive: they carry the traveller's full name, booking references and sometimes
passport numbers. The owner chose (17 Nov 2026) to keep them in private cloud storage, like Moment
photos, so they are on every device and survive a lost phone.

## Decision

1. **Bookings are a fourth list inside the expedition record** (`expeditions.bookings`, validated
   JSONB, up to 60), following ADR 0013. Each booking is
   `{ id, kind, status, title, starts_at?, ends_at?, origin?, destination?, provider?, reference?,
   price_amount? + price_currency?, notes? }`:
   - `kind`: flight, stay, train, bus, ferry, car, activity, other.
   - `status`: idea, to_book, booked, cancelled.
   - Times are **local wall-clock times as printed on the ticket** (`2026-12-11T08:15`), without a
     time zone. Each end of a flight is in its own zone; showing exactly what the ticket says is what
     travellers check against, and nothing is shifted by the phone's zone.
   - An older app that sends no `bookings` key leaves them unchanged; it never wipes them.
2. **Ticket files are separate synced rows** (`expedition_documents`), because a file needs its own
   upload state and cleanup, exactly like `moment_photos` (Phase 2d):
   - `{ expedition_id, booking_id (nullable: the whole expedition), file_name, mime_type, object_path,
     bytes, position }`, owner-only RLS, and the row is refused until the file exists in storage.
   - Files live in a new private bucket, `private-documents`, at `{owner_id}/{id}.pdf|.jpg`, owner-only
     folders, PDF or JPEG only, 10 MB each.
   - **PDFs are kept as they are.** A screenshot or photo of a ticket is re-encoded on the phone as
     JPEG (no EXIF or GPS), like every photo. The app checks a PDF really starts with `%PDF`.
   - Deleting a ticket, its booking, its expedition or the account removes the file through
     `media-cleanup`, which now also handles this bucket.
3. The export lists ticket files (`expedition_documents`); bookings are already inside each expedition.

## Consequences

- One new synced table, one new bucket, and the photo upload path reused, so the sync protocol does
  not change.
- PDFs keep any metadata their issuer wrote (for example the airline's software name). That is
  information about the ticket, not about the traveller's device or location, and the file stays
  owner-only.
- Shared expeditions (Phase 6) would need per-item booking rows and a sharing rule for tickets; that
  needs a new ADR.
- A new native module (`expo-document-picker`) means the next phone build must be a fresh dev or
  release build.
