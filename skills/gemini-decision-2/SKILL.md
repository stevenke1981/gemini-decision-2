---
name: gemini-decision-2
description: "Use Gemini Decision 2 for closed-set judgments, rubric scoring, routing tasks or selecting supplied skills and UI element IDs through gd2_* MCP tools or the gemini-decision-2 CLI."
---

# Gemini Decision 2

Decision calls send input and question text to Google by default and may incur charges. Use only authorized data and budget. For offline inspection pass `live: false` inside the tool arguments or CLI `--dry-run`. A preview contains the original input and has no prediction.

1. Check `gd2_doctor` for key presence and `gd2_help` for tools. If MCP is unavailable, run `node bin/gemini-decision-2.js help decide` from the checkout. Keep keys in the host environment.
2. For one question use `gd2_noul` (P(yes)), `gd2_choice` (ID-to-description map) or `gd2_score` (ordered descriptions, level 0 first). Group independent questions over shared input in one `gd2_decide` call. A question cannot rely on another answer in the same call.
3. Use `gd2_route` or `gd2_skills` with a task and actual candidates, or `gd2_locate` with a target and current UI labels. Supply 2–254 distinct IDs. Reserve `none`. For example, call `gd2_skills` with `{"task":"Check a clip's timestamps","candidates":{"audio":"Inspect media streams","edit":"Edit prose"}}`.
4. Read `selected` only on `recommended`. On `ambiguous` or `no_match`, clarify the input or candidates. Verify current state and authorization before acting. The tools only advise.
5. Report the answer, confidence and relevant uncertainty. A high-confidence no has a low `noul`. Scores are fractional expectations. For errors read `error.fix` and check usage before repeating a timed-out call.
