PulseChat Phase 29.6 — first-contact message requests

LOCAL CHECK
1. Extract over the completed Phase 29.5 source.
2. Run: npm ci
3. Run: npm run qa:phase29-6

LIVE SUPABASE
1. Run supabase/migrations/202609190034_phase29_6_direct_message_requests.sql
2. Run supabase/phase29_6_verify.sql
3. Confirm all six result columns are true.
No Edge Function deployment is required.

TWO-ACCOUNT ANDROID TEST
1. Use two accounts that have never had a direct conversation.
2. Account A searches Account B and opens the new chat.
3. A can send five text introductions, each at most 200 characters.
4. Confirm A cannot attach, reply, react, edit, delete or call while pending.
5. Confirm B sees Accept, Decline and Block and cannot reply while pending.
6. Accept: confirm both accounts can message, attach and call normally.
7. Repeat with another untouched pair/account: Decline closes only the request.
8. Repeat with another untouched pair/account: Block closes the request and the
   sender appears under Settings > Privacy & security > Blocked users.
9. Confirm all pre-Phase-29.6 direct conversations still work normally.

Suggested commit:
feat(messaging): add first-contact message requests
