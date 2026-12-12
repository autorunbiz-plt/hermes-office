# Test the release locally

Set `OFFICE_TEST_SCHEMA` to a scratch file containing a **schema-only** export from a local Hermes database (`sqlite3 -readonly <home>/state.db '.schema'`). Never use real rows. Set `OFFICE_TEST_TMP` and `OFFICE_BROWSER_OUTPUT` to scratch directories. Run with the Hermes Python that has Pillow:

```text
python -m unittest discover -s tests -p test_office.py -v
python scripts/build-release.py
python tests/integration.py
```

Set `OFFICE_BROWSER=1` to add the Mac-only Chrome/Playwright suite using `/usr/bin/python3` with Pillow. The integration test installs from the local release into a temporary home with spaces, never contacts the production release site, and always stops the test listener. Keep all screenshots, including the in-room starter board, and fixture databases outside the repository. The browser test uses isolated desktop and phone-width contexts, not a physical phone.
