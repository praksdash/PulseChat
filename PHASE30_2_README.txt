PulseChat Phase 30.2 — pinned important notices

ONE OBJECTIVE
Approved owners/admins can pin or unpin up to three existing announcements;
approved members see those notices once above the normal feed.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase30-2

DEPLOY DATABASE
Apply after all earlier migrations:
  supabase/migrations/202609200036_phase30_2_pinned_community_notices.sql

VERIFY DATABASE
Run:
  supabase/phase30_2_verify.sql
Every final value must be true.

DEVICE CHECK
- Publish four announcements as owner/admin.
- Pin three; the fourth must be refused until one is unpinned.
- Approved member sees pinned notices at the top with no admin controls.
- Unpin and confirm both devices refresh.

No Edge Function deployment is required.

GIT COMMIT MESSAGE
feat(communities): add pinned important notices

Stop before Phase 30.3 until live verification and device testing pass.
