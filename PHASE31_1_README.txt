PulseChat Phase 31.1 — private community PDF documents

ONE OBJECTIVE
Owners/admins upload immutable PDFs up to 10 MB; approved community members
list and open them through five-minute signed private links.

INSTALL AND CHECK
1. npm ci
2. npm run qa:phase31-1

DEPLOY DATABASE AND STORAGE POLICIES
Apply after all earlier migrations:
  supabase/migrations/202609210042_phase31_1_community_documents.sql

VERIFY DATABASE
Run:
  supabase/phase31_1_verify.sql
Every final value must be true.

DEVICE CHECK
- Owner/admin chooses and uploads a real PDF under 10 MB.
- Approved resident sees it through private Realtime refresh and can open it.
- Ordinary members have no upload form; pending members cannot list/read it.
- Non-PDF and oversized files are rejected.
- Confirm reopening the app reloads the document list.

No Edge Function deployment is required. A fresh EAS build is required because
expo-document-picker is a native dependency.

GIT COMMIT MESSAGE
feat(communities): add private PDF document library

Stop before Phase 31.2 until live verification and device testing pass.
