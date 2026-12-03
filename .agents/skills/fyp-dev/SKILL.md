---
name: fyp-dev
description: Implement a scoped feature or bug fix in PetLostApp (Vue 3/TS + Express/Mongoose) matching existing Codex patterns, then verify safely.
---

# PetLostApp Scoped Feature & Bug Implementation

1. **Check Context & Existing Patterns First:**
   - Consult `docs/development/AUDIT_FINDINGS_CHECKLIST.md` for current repair/verification status only (do not start unapproved checklist items).
   - Inspect the closest existing Vue 3 component (`src/`), Express route/Mongoose model (`server/`), and shared types (`shared/`) to match naming, styling, localization/theme, and error-handling conventions.
2. **Plan Minimal Changes:**
   - Present a concise implementation plan listing only the files to create or modify. Do not add `npm` dependencies, mutate Atlas/live data, or access `sample_mflix` without explicit approval.
3. **Implement & Verify:**
   - Apply the smallest justified diff adhering strictly to `AGENTS.md`.
   - Run relevant checks (`vitest`, `eslint`, or TypeScript/Vite build) and verify UI flows with the Browser Subagent when applicable (using isolated fixtures only).
4. **Handoff Report:**
   - Summarize changed files, exact checks run (distinguishing mocks, isolated DB tests, and browser checks), limitations, and Git state. Do not commit or push automatically.
