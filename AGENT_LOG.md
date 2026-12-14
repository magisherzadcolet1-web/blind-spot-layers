# Agent log: who did what

This log records what each AI agent did on this project and what Magí (the human author) checked or decided. It is
built **only** from what is written in the project files: this repository's `README.md` ("How this was built"),
`VALIDATION.md`, the lab notes in `validacion/*.md`, the git history, and the author's private working notes for the
simulator and for this application (not published; referred to below as "working notes"). Where no file records a human
check, the table says **not recorded**. That does not mean no check happened. It means there is no written record of it.

## Tools

- **Claude Code** (Anthropic). The git commits carry the trailer `Co-Authored-By: Claude Opus 5.5`, so that is the
  model recorded for the commits of 14/12/2026. No model is recorded for the earlier work (November 2026).
- **Codex** (OpenAI), used mostly as a **read-only reviewer** of Claude's code, results and text. No model name is
  recorded in the files.

General statement in `README.md`: most of the code was written by these agents "under Magí's direction". According to
the README, Magí defined the goal and the questions, chose the historical fires, gathered and checked the official
perimeters, ignition times and press figures, ran the tests, compared results with what really happened, and decided
what could honestly be claimed. The README does not say when each of these happened. The table below gives the
dated records.

Note on git: all four commits list Magí as git author. The git author field shows whose machine and identity made the
commit. It does not show who wrote the code.

## Timeline

| Date | What was built or done | Agent | How it was checked | Human check or decision (only if a file says so) |
|---|---|---|---|---|
| 15/11/2026 | Simulator v0.1: grid engine (Dijkstra, 16 neighbours), wind ellipse, slope, fuel moisture, rain pause, scenario set, web demo. Base spread rates tuned **by eye** on a hypothetical case. | Not stated per file. The working notes describe the session that built it as a Claude session. | Codex cross-review: **6 bugs fixed** (ellipse units, hourly weather per step and rain pause, water barriers crossed by jumps, misaligned land-cover tiles, rain shifted by one hour, clouds/no-data treated as fuel). Codex also found that the "real" test case was not a real fire (wrong date and place). After that, the notes say: "no validation against a real fire yet". | The working notes describe it as Magí's new project. No individual check is recorded. |
| 15/11/2026 | Validation v0.2: 3 Catalan fires from 2022 with official perimeters. Calibrated on Pont de Vilomara and Baldomar (grid search, 72 combinations), then a blind **parameter** test on Corbera d'Ebre. Ablation of the three v0.2 changes. | Claude (scripts and runs, per working notes) | Codex read-only review (`validacion/VALIDACION.md`): found no code or metric errors. Its objections were added: the ignition uses the perimeter, so the test is blind for parameters only; equal-area shape does not validate spread at a given hour; ablation was needed; wind sensitivity does not prove that wind is the largest error. | Choice of fires and gathering of perimeters/press figures: README general statement only. No dated record. |
| 16/11/2026 | v0.2.1: terrain wind (valley channelling + MicroMet, left **off**), comparison of five wind sources, fix of a **one-hour daylight-saving shift** in historical weather. | Claude | Codex read-only review (`validacion/VIENTO.md`): confirmed the one-hour bug and its fix, and found **7 more problems**, all fixed before the final tables (MicroMet sign error downwind, MicroMet normalisation, station averaging and quality filtering, models queried at a different point, an outdated first terrain test, ensemble size mismatch and voting, station wind not vector-averaged). Codex also toned down a conclusion about wind sources. | not recorded |
| 18/11/2026 | Satellite filtering experiment with NASA FIRMS on the 3 original fires (`validacion/ASIMILACION.md`). | Claude prepared the data, wrote `asimilacion.mjs` and ran the simulations. | Codex read-only review: found a **vote-counting bug** (fixed) and asked for a more careful wording. For example, the fair comparison is 0.52 to 0.74 (ensemble vs. ensemble), not 0.49 to 0.74. | not recorded |
| 18/11/2026 | 7 newer Catalan fires (2019-2024) added; `asim2.mjs` written and run. | Claude | Codex reviewed the results and pointed out that the shape score **does not improve on average** (0.52 to 0.53). Portbou 2023 discarded (no detections inside the perimeter). | not recorded |
| 14/12/2026 16:59 | Commit 1: English public-ready snapshot (README, VALIDATION, ATTRIBUTIONS, licences, data for 10 fires, results). | Claude Opus 5.5 (co-author trailer) | README: `npm run calibrate`, `npm run blind-test` and `npm run satellite-new-fires` were run from a clean copy on 14/12/2026 and **reproduced the stored result files exactly**. The files do not say who ran them. | not recorded |
| 14/12/2026 17:10 | Commit 2: static layer-comparison page `site/blind-spots.html` (official perimeter, VIIRS footprints, model output; agreement map; experimental-use banner). | Claude Opus 5.5 (co-author trailer) | No separate check recorded beyond the export script. | not recorded |
| 14/12/2026 17:12 | Commit 3: printable tactile terrain model of the Pont de Vilomara burn scar (`terrain-model/`). | No co-author trailer on this commit. The working notes for the application say Claude made the model. | `preview.png` is a render. The model **has not been printed**. | Printing waits for Magí's OK (working notes). Not yet given in any file. |
| 14/12/2026 17:57 | Commit 4: small-species layer from GBIF (CC0 / CC BY records only; CC BY-NC records counted, not shown; Pont de Vilomara capped at 3,000 records per period). | Claude Opus 5.5 (co-author trailer) | Fact audit of the application letter (Claude subagent, 14/12, 50 claims): 48 backed by files, 2 flagged as unsupported. One of them is the GBIF "zero records" claim for Corbera, because CC BY-NC records were not classified inside/outside. | not recorded |
| 14/12/2026 | Application letter and supporting material (separate from this repo). | Claude drafted. Codex did read-only reviews (rankings, cold-reader juries, wording). | Several Claude and Codex cold reviews; fact audit above. | Pending Magí decisions recorded in the working notes: whether to publish this repository and demo, which GitHub account to use, whether to print the model, whether to send any emails, confirmation of some licences. The notes state that **nothing has been published, sent, printed or contacted**. |

## Known limits (see `README.md` "Blind spots" and `VALIDATION.md`)

- **No fully blind test.** On all 10 fires the ignition was placed inside the official final perimeter, so it already
  uses the answer. Corbera d'Ebre is blind for the parameters only, and its ignition ended up 3.4 km from the place named
  in the press. (An 18/11 working note says the newer fires' ignition came from the first satellite pass "without
  looking at the perimeter". `VALIDATION.md` says it was then snapped to the nearest burned cell. The stricter wording in
  `VALIDATION.md` applies.)
- **Timing is wrong.** Modelled ÷ reported area at a given hour: **×0.4 to ×11** on the 3 original fires (Corbera
  2,686 ha vs about 250 ha at 21:00) and **×3 to ×47** on the 7 newer fires.
- **Shape** (Sørensen at equal final area) is 0.49 / 0.79 / 0.44 on the 3 original fires. It uses the final area, which
  is unknown during a real fire.
- **Rain restart bug (open).** `npm test` shows the fire does not restart within the 6-hour test after two hours of rain,
  although the code comments expect it to. Not yet investigated.
- No firefighting, no spotting, one wind for the whole area, generic fuels, 10 fires in one region, no automated
  pass/fail tests.
- This is a research tool. It has **not** been validated and it is not for operational use.
