# Phase 30.1 acceptance — community announcements

## One objective

Give each active apartment community one private, organised announcement feed.
Approved members can read it. Only approved owners and administrators can
publish immutable plain-text announcements.

## Why

Official society updates are easily lost in general chat. This phase creates a
separate trusted location without exposing member phone numbers or adding the
complexity of comments, media or moderation.

## Included

- 2–120 character title and 1–2,000 character plain-text body;
- newest-first, bounded keyset feed for approved members;
- owner/admin-only publishing with server-side rate limits;
- author name/avatar attribution without email or phone projection;
- metadata-only private realtime refresh; and
- Android/Web accessible empty, loading, error, refresh and pagination states.

## Deliberately excluded

Pinning, editing, deleting, comments, reactions, attachments, push alerts,
scheduled publishing, read receipts and emergency priority are later phases.

## Automated acceptance

Run:

```powershell
npm ci
npm run qa:phase30-1
```

The command must finish with no failing type, lint, unit, security, source,
Android-export or Web-export checks. Existing transitive dependency and owner
operations warnings must be assessed separately and are not converted into
false passes.

## Live Supabase acceptance

1. Apply `supabase/migrations/202609200035_phase30_1_community_announcements.sql`.
2. Run `supabase/phase30_1_verify.sql` and confirm every final column is `true`.
3. With two approved Android accounts, publish as owner/admin and confirm the
   member feed refreshes and displays the same title/body.
4. Confirm an ordinary member sees no composer and cannot call the publish RPC.
5. Confirm a pending/non-member account cannot list the feed.

Phase 30.1 is accepted only after the automated gate, live verification and
two-account device evidence pass. No Edge Function deployment is required.
