# Test the release locally

Set `OFFICE_TEST_SCHEMA` to a scratch file containing a **schema-only** export from a local Hermes database (`sqlite3 -readonly <home>/state.db '.schema'`). Never use real rows. Set `OFFICE_TEST_TMP` and `OFFICE_BROWSER_OUTPUT` to scratch directories. Run with the Hermes Python that has Pillow:

```text
python -m unittest discover -s tests -p test_office.py -v
python scripts/build-release.py
python tests/integration.py
```

Set `OFFICE_BROWSER=1` to add the Mac-only Chrome/Playwright suite using `/usr/bin/python3` with Pillow. The integration test installs from the local release into a temporary home with spaces, never contacts the production release site, and always stops the test listener. It covers a second install without data loss, update preserving a synthetic custom look, an occupied preferred port, verified uninstall, and retained Hermes databases plus unrelated skills. Keep all screenshots, including the in-room starter board, and fixture databases outside the repository. The browser test uses isolated desktop and phone-width contexts, not a physical phone.

Verify the backward-compatible path separately: install the public v0.1.0-beta ZIP using the bootstrap from that tag in a disposable `HERMES_HOME`. Put a synthetic look in `local/`, open the old office, then use the old `office.py update --release-base <file:///.../>` against the candidate. Check that the look, settings, and unrelated Hermes data survive; uninstall while the office is open and check that no Office listener or owned skill remains. Keep the ZIP member names compatible with the old bootstrap's allowlist.

For graphics-specific checks from `client/`, run the following with the dev dependencies installed. `turntable.py` takes the local Vite URL and a scratch output directory. Inspect its contact sheets; a decoded strip is not proof that the whole character is visible or grounded in the room.

```text
./node_modules/.bin/esbuild tests/room-state.ts --bundle --platform=node --outfile=<scratch>/office-room-state.cjs
node <scratch>/office-room-state.cjs
/usr/bin/python3 tests/mobile-atlas-memory.py
./node_modules/.bin/vite --host 127.0.0.1
/usr/bin/python3 tests/turntable.py http://127.0.0.1:5173 <scratch>/turntable
/usr/bin/python3 tests/seated-facing.py http://127.0.0.1:5173 <scratch>/seats
```

Inspect `all-seats.png` and the individual seat boards. Each desk sitter faces its monitor with the chair behind them, and each sofa sitter faces into the room, at all eight bearings in day and night.
