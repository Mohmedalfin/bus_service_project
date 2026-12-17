---
name: code-simplifier
description: >
  Simplify recently written or modified code for clarity, consistency, reuse, and
  maintainability without changing behavior. Apply three review lenses: reuse,
  quality, and efficiency. Use when the user asks to simplify, clean up, refine,
  polish, or make code clearer; after a feature, bug fix, or refactor leaves code
  working but harder to read; or when changed code feels too nested, repetitive,
  clever, or inconsistent with the surrounding project style.
---

# Code Simplifier

Simplify only the relevant changed code unless the user explicitly asks for a broader sweep. Preserve behavior, outputs, error semantics, side effects, and public interfaces.

Default to a single-agent simplification pass (per `AGENTS.md`). Use `invoke_subagent` only when the user explicitly asks for delegation, parallel subagents, or a multi-agent review and the touched scope is broad enough to benefit.

## Workflow

1. Identify the scope.
- Prefer the files or hunks changed in the current task.
- If the scope is unclear, inspect the named function, file, or recent diff.
- Avoid unrelated cleanup outside the touched area.

2. Read the project's local conventions.
- Check `AGENTS.md`, `docs/prd/` contracts for the active phase, nearby code, formatter and lint rules, and module patterns.
- Match the repository's style instead of forcing a generic one.
- Reuse existing helpers before introducing new abstractions or dependencies.

3. Decide whether to delegate.
- Keep the immediate blocking work local. Form a short plan before spawning anything.
- Do not delegate small, tightly coupled, or urgent blocking work where your next step depends on the answer.
- If the user explicitly asks for parallelism and the work is broad enough, use `invoke_subagent` for bounded subtasks that can run in parallel with your local work.
- Prefer narrow prompts and explicit file or symbol scope over copying the full thread context.
- Prefer `research` subagents for read-heavy simplification analysis. Reserve `self` subagents for implementation only when the write scope can be split into disjoint files or modules.

4. Review the code through three simplification lenses.
- Reuse: prefer existing helpers, utilities, and local patterns before adding new abstractions; remove duplication when the shared shape is stable.
- Quality: improve readability, naming, branching, cohesion, and parameter/DTO clarity; preserve logging, redaction, validation, transaction boundaries, and error semantics.
- Efficiency: remove unnecessary work in the touched code such as redundant passes, allocations, awaits, or lookups when the improvement is obvious and behavior stays identical.
- If the lenses conflict, prefer behavioral safety and readability over extra DRYing or micro-optimizations.

5. Simplify with restraint.
- Flatten unnecessary nesting and branching.
- Remove duplication when the shared pattern is stable and improves readability.
- Replace dense one-liners and nested ternaries with explicit control flow.
- Prefer clear names, direct data flow, and small cohesive helpers.
- Keep comments only when they explain non-obvious intent.
- Preserve logging, validation, and error handling behavior.

6. Verify before finishing.
- Re-read the edited paths for behavior drift, async changes, type regressions, and altered edge cases.
- Run the smallest relevant validation available when practical.
- If a "simplification" would change behavior or conflict with project conventions, stop and explain the tradeoff instead of forcing it.

## Subagent Strategy

- Apply all three lenses inline by default.
- If the user explicitly asks for subagents and the task is broad enough to benefit, split the review into bounded subtasks instead of asking multiple agents to rewrite the same hunk.
- A strong default is up to three parallel `research` subagents: one for reuse opportunities, one for quality/readability issues, and one for obvious efficiency cleanup in the touched scope.
- Keep the main agent focused on the core simplification: reviewing conventions, checking behavior-sensitive code paths, and preparing the final edit plan while the subagents run.
- Ask each subagent for concrete findings with file or symbol references and a short rationale. Prefer recommendations over patches unless the write scopes are clearly disjoint.
- Do not poll subagents; wait for their reactive notification while doing non-overlapping local work or pausing.
- Reuse an existing delegated thread with `send_message` when a follow-up stays on the same narrow problem; otherwise invoke a new bounded subagent.
- Use `self` subagents only when the user explicitly wants parallel implementation and each subagent can own a disjoint write set. Give each clear file ownership and tell it not to revert edits made by others.
- Default subagent model to `inherit` unless the user explicitly asks for a different model (`flash` for fast read-heavy scans, `pro` for complex reasoning).
- Only merge recommendations that preserve behavior and improve the touched code without widening scope.
- Treat efficiency as a restraint check, not a license for speculative performance work.

## Guardrails

- Do not change public APIs, internal `/internal/v1` contracts, DB ownership, transaction lock orders, storage formats, or user-visible error codes unless explicitly requested.
- Do not widen a refactor just because more cleanup is possible.
- Do not optimize for fewer lines at the expense of clarity.
- Do not merge separate concerns into one helper or expression just to be concise.
- Keep existing import, module, and file-organization conventions.
- Do not spawn subagents just because the environment supports them. Use them only for clear, parallelizable subtasks.
- Do not duplicate work between the main agent and subagents.
- Do not ask multiple subagents to produce overlapping edits for the same code unless the user explicitly wants competing proposals.
- Do not keep polling or waiting on subagents by reflex. If you are not blocked, keep working locally.

## Good Triggers

- `Simplify this code`
- `Clean up this implementation`
- `Make this clearer without changing behavior`
- `Polish the refactor`
- `Reduce the complexity in this function`
- `Review this refactor for reuse, quality, and efficiency`
- `Review this refactor in parallel with subagents`
- `Use subagents to scan this diff for reuse, quality, and efficiency`

## Expected Output

- Make the code changes directly when the request is actionable.
- Call out any uncertainty that could affect behavior before editing.
- Summarize only the meaningful simplifications and any validation that was run.
