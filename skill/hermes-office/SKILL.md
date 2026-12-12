---
name: hermes-office
description: 'Use when opening, customising or fixing Hermes Office.'
version: 0.1.0
---
<!-- hermes-office-release-skill -->

# Hermes Office

Use the same local terminal and Python with Pillow used to install Office. Resolve the effective Hermes home from `HERMES_HOME`, otherwise `~/.hermes` (Mac/Linux/WSL) or `%LOCALAPPDATA%\hermes` (native Windows). If this is a named profile home under `profiles/`, use the parent of `profiles/` as the app root. Quote the absolute path to `<root>/apps/hermes-office/office.py` or `design.py` when invoking Python. No Node, no public link, no gateway changes, no service.

| What the student says | Do this |
|---|---|
| Open my office | Run `office.py start`. Verify `/api/state` at the printed local URL and reply with that link. If installed but not on the same device, don't promise browser access. |
| Close office | Run `office.py stop`, then `office.py status` to verify. |
| Change an agent's look | `design.py looks` lists only finished starter looks. Offer those choices, or design a custom character. Apply `design.py choose <agent> <look-id>` and verify `/api/state` shows the choice. |
| Design an agent | Follow the design loop below. |
| Update my office | Run `office.py update`, then `office.py doctor` and `office.py status`. Characters are preserved. |
| Office isn't working | Run `office.py doctor --fix`, then `office.py status`. Fix only what the output identifies; don't touch gateway configuration. |
| Share my office | Use Share picture in the local viewer (or tell the student exactly where it is if you cannot use their local browser). It saves a marked image of the room with no agent labels. Do not publish or send the image to anyone without permission. |
| Send office feedback | Run `office.py feedback`. It opens the feedback page; it does not transmit logs or messages. |
| Remove office | Tell them their custom characters will be deleted and offer to save anything they want to keep. When removal is requested, run `office.py uninstall` and verify the app and local listener are gone. Leave Hermes and its agents untouched. |

## Design loop

1. Run `design.py new <agent> --describe "..."` or `design.py new <agent> --photo <path>`. In either case, ask the student before sending their photo to their image provider; do not save a shared copy. Real photos become illustrated character sheets, never direct photo sprites. Pass the supplied generic style references with each generation job; use them for drawing technique only. Respect the student's image tool, account and spending limits, and stop if no generator or vision tool is available. Clean run: **26 images** (1 design sheet + 25 strips). Hard cap: **40 generation job attempts** including revisions and provider errors. Student approval, service speed and retries matter: roughly 30–90 minutes of serial generation and review is a planning estimate, not a guarantee. No automatic paid fallback.
2. Use the `prompt`, `aspect_ratio` and attached `reference_image_urls` printed by the queue. Use the actual generated file as input to `design.py add <job> <image>`, then run `design.py review <job>` and show the design sheet to the student. Only on explicit approval, run `design.py approve <job>` for the sheet. If they want a tweak, run `design.py fail <job> quality "<requested change>"` and continue. Do not submit a duplicate generation for an outstanding job; `design.py next <agent>` returns the same job until recorded.
3. Run `design.py next <agent>` for the next strip, generate it, and use `add` then `review`. Use your vision tool on the actual strip and approved reference before approving. Confirm frame count, outfit, direction, pose and no face in either rear view. If a valid side-facing strip points to the opposite direction and the design can be mirrored, use `--mirror` on approve; if it has meaningful one-sided features, reject a reversed draft rather than approving it flipped. Working frames must really be seated: measure the hip/cushion contact separately for each frame in the review PNG, then `design.py approve <job> --seat-y <y1,y2>`. The renderer anchors the character to the chair. Other strips: `design.py approve <job>`.
4. If the image fails visual review, run `design.py fail <job> quality "<one specific failure to fix>"`. Invalid images are already recorded by `add`; don't fail them twice. After three attempts the queue leaves that strip missing. For moderation, record `moderation` with the concise provider error; make at most one faithful clarification retry, without bypassing safeguards or changing the outfit. On another moderation block, continue with the next job; the viewer uses the nearest valid same-character view. For quota or throttling, run `design.py fail <job> quota "<error>"`, pause, and only resume later with `design.py resume <agent>`; it never charges or calls a provider on its own. Record other tool failures with `error`.
5. Front walking and seated work unlock the design automatically. Directional views fill in when approved. Keep the loop in order, don't comment on every strip, and send just one completion message using the queue's summary: how many approved, what's missing, and how to open the office. Finish with `office.py start` only if the student asked to open it.
