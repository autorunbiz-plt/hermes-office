"""Run the real MobileAtlas + Three/WebGL residency test in desktop Chrome emulating a phone."""
import json
import socket
import subprocess
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

def main():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    server = subprocess.Popen(['npx', 'vite', '--host', '127.0.0.1', '--port', str(port), '--strictPort'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=CHROME, headless=True, args=['--enable-gpu', '--ignore-gpu-blocklist'])
            context = browser.new_context(viewport={'width':390,'height':844}, device_scale_factor=1, is_mobile=True, has_touch=True)
            page = context.new_page(); errors=[]; logs=[]
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: logs.append(m.text) if m.type=='error' else None)
            url=f'http://127.0.0.1:{port}/tests/mobile-atlas-memory.html'
            for _ in range(60):
                try:
                    page.goto(url, wait_until='load', timeout=2000); break
                except Exception: time.sleep(.25)
            try: page.wait_for_function('window.__mobileAtlasMemoryReport !== undefined', timeout=30_000)
            except Exception: print({'url':page.url,'title':page.title(),'body':page.locator('body').inner_text()[:500], 'errors':errors, 'console':logs}); raise
            report=page.evaluate('window.__mobileAtlasMemoryReport')
            browser.close()
            print(json.dumps({'viewport':[390,844], 'report':report, 'pageErrors':errors}, indent=2))
            if errors or report.get('result')!='PASS': raise SystemExit(1)
    finally:
        server.terminate(); server.wait(timeout=5)

if __name__=='__main__': main()
