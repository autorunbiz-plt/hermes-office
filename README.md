# Hermes Office · Free beta

Hermes Office is a private, free-beta 3D room for the Hermes agents on your computer. See who's working at a desk, taking a break, or offline. If the office can't read a fresh status, it says so.

## Get started

Tell your **local** Hermes agent:

```text
Install this: autorunbiz.com/hermes-office
```

Your agent installs a checked release and opens the office in your browser. [Installation steps for agents](https://github.com/autorunbiz-plt/hermes-office/blob/main/INSTALL-FOR-AGENTS.md). No Node, service, account or public port. The viewer works at phone widths but its private URL can only be opened on the computer hosting it.

Try “open my office”, “change my agent’s look”, “design my agent”, “share my office” or “close office”. Drag with a mouse to orbit, or drag to pan and twist with two fingers to orbit on a touch screen. Pinch or scroll to zoom. **Fit all** resets the camera. Select an agent to see its status, model and last activity. **Share picture** saves a PNG without name labels; it does not post anything.

## What’s new in 0.2

- The office follows your computer’s local clock, with gradual changes in lighting. Agents that go offline walk to the door. Walls and plants cut away when they block your view.
- Narrow screens use less graphics memory. The view can recover from a graphics reset without reloading the page.
- Existing students can ask their local Hermes agent to “update my office”. Updates keep your looks and settings. To remove the app, say “remove office”. See the [recovery and removal steps](https://github.com/autorunbiz-plt/hermes-office/blob/main/INSTALL-FOR-AGENTS.md#recovery-and-removal) for terminal commands.

## Looks and privacy

- Pick Green hoodie, Rust cardigan, Teal scarf, Mustard overalls, Blue pullover or Enamel robot. Each has 25 strips across five drawn angles, plus five seated sofa angles. The opposite side angles are mirrored.
- For a custom look, your agent first shows a four-view character sheet. After you approve, it makes 25 animation strips. That's 26 images on a clean run, up to 40 generation attempts including retries. A serial run may take 30–90 minutes or longer with quotas and revisions. The character can appear before the whole set finishes. The app doesn't contact an image service; your agent uses its own configured tool, with your permission before using a photo.
- Status, display name, model and last activity stay on this machine. The office reads only a narrow set of local database fields and gateway status metadata. No transcripts, commands, external tracking or auto-start. Gateway state is sampled, so a quick task may finish between refreshes. Stale or unsupported telemetry is not reported as idle.
- Up to four local agents, best with one or two. For a plain terminal check use `office.py doctor` with the same Python interpreter your Hermes installation uses. Mac tested; native Windows and WSL have compatibility code but still need on-device verification.

## Development

The `viewer/` directory is the shipped static bundle. Maintainers run `npm --prefix client ci` and `npm --prefix client run build` to rebuild it with Vite; the student install never needs Node or npm. Run `python3 scripts/build-release.py` to emit `dist-release/hermes-office.zip` and `SHA256SUMS`. Run `python3 scripts/leak-check.py` on source and the ZIP before publishing. See `tests/` for synthetic, local-only verification.

To undo a local source revision, revert that commit and rebuild the ZIP. This does not remove existing students’ local looks or Hermes data.

[Made with AutorunBiz](https://autorunbiz.com/hermes-office) · Personal and educational use. See [LICENSE](LICENSE).
