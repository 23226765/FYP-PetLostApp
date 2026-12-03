# PetLost FYP — Co-Developer & Architecture Rules

## Multi-Agent Harmony (Codex / GPT-Sol + Antigravity)
- This codebase was primarily built with OpenAI Codex (GPT-Sol). Match the existing folder structure, naming conventions, state-management patterns, and styling system (Instagram-inspired minimalist UI) strictly.
- **Scoped Edits Only:** Implement only the requested feature or bug fix. NEVER refactor, rename, or reorganize untouched files or functions.
- **No Unapproved Dependencies:** Do not install new npm/pubspec/pip packages unless I explicitly approve them in the plan first.
- **Preserve Existing Logic:** When fixing a bug, apply the smallest possible diff rather than rewriting an entire component or service.

## Code Quality & Verification
- Handle edge cases cleanly: missing/oversized pet photos, denied GPS permissions, null API responses, and async race conditions on post status updates (Lost vs. Found).
- After implementing a feature or fix, verify it compiles cleanly and test the user flow via the Browser Subagent when applicable.
