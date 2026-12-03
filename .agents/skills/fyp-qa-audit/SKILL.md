---
name: fyp-qa-audit
description: Run a read-only bug audit and non-mutating Browser Subagent UI verification on PetLostApp aligned with AUDIT_FINDINGS_CHECKLIST.md.
---

# PetLostApp Read-Only QA & Browser Audit

1. **Static & Logic Audit (Read-Only):**
   - Review `docs/development/AUDIT_FINDINGS_CHECKLIST.md` to avoid duplicating already-tracked closed items.
   - Scan `src/`, `server/`, and `shared/` for unhandled promise rejections, missing null checks, Express/Mongoose validation or auth/privacy gaps, and async race conditions (e.g., Lost vs. Found status updates, media uploads, denied GPS permissions).
   - Do NOT edit source files or mutate database/Atlas records. Never access `sample_mflix`.
2. **Browser Verification (When Local Dev Server Is Available):**
   - Launch the Browser Subagent against the local Vite dev server on mobile viewport dimensions.
   - Verify core flows (Login, Feed/Search/Filter, Pet Detail, and non-destructive or isolated-fixture Post Creation) and capture screenshots/Artifacts for the FYP report.
   - Never claim browser/live checks passed if the server or backend was unavailable.
3. **Structured Audit Report:**
   - Save the report to `docs/qa-audit-report.md` clearly separating: **Confirmed Defects**, **Suspected Risks**, and **Missing Verification** (noting exact file/line, reproduction steps, and minimal suggested patches).
