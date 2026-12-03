---
name: fyp-qa-audit
description: Run a read-only bug audit and automated Browser Subagent UI verification on the PetLost FYP app without modifying core source files.
---

# PetLost FYP QA & Browser Audit

1. **Static & Logic Audit (Read-Only):**
   - Scan the repository for unhandled promise rejections, missing null checks, API error gaps, and race conditions in post creation or status updates.
   - Output a prioritized bug table (Severity, File/Line, Issue, Minimal Fix) without modifying core source files.
2. **End-to-End Browser Verification:**
   - Launch the Browser Subagent against the local dev server.
   - Test primary user journeys: Login, Create Lost Pet Post (with image and location), Filter/Search Feed, and View Pet Detail.
   - Capture visual Artifacts (screenshots and flow recording) on mobile viewport dimensions for the FYP report.
3. **Summary Report:**
   - Save a Markdown QA report at `docs/qa-audit-report.md` summarizing passed flows, detected bugs, and minimal patches for GPT-Sol.
