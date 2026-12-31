"""Check decoded bearings and frame every desk and sofa cushion in the actual studio."""
import base64
from io import BytesIO
from pathlib import Path
import sys

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
VIEWS = ('back', 'rear-three-quarter', 'side', 'front-three-quarter', 'front',
         'front-three-quarter', 'side', 'rear-three-quarter')
TILE = (260, 182)


def main(url, output):
    output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', args=['--enable-gpu', '--ignore-gpu-blocklist'])
        context = browser.new_context(viewport={'width': 800, 'height': 550}, device_scale_factor=1,
                                      reduced_motion='reduce')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda m: errors.append(m.text) if m.type in ('warning', 'error') else None)
        page.route('**/starters/**', lambda r: r.fulfill(path=ROOT/'viewer'/'starters'/r.request.url.split('/starters/', 1)[1]))
        sheet = None
        boards = {}
        checked = 0
        for theme, hour in (('day', 12), ('night', 23)):
            page.clock.set_fixed_time(page.evaluate('(hour) => {const d = new Date(); d.setHours(hour,0,0,0); return d.toISOString();}', hour))
            page.goto(url+'/tests/turntable.html', wait_until='networkidle')
            assert page.evaluate('new Date().getHours()') == hour
            seats = page.evaluate('seatIds')
            assert any(s.startswith('desk-') for s in seats) and any(s.startswith('sofa-') for s in seats)
            if sheet is None:
                sheet = Image.new('RGB', (TILE[0]*8, TILE[1]*len(seats)*2), '#25282f')
                boards = {s: Image.new('RGB', (TILE[0]*4, TILE[1]*4), '#25282f') for s in seats}
            for j, seat in enumerate(seats):
                station = page.evaluate('setSeat', seat)
                tag = page.locator(f'.name-tag[data-station="{station}"]')
                desk = seat.startswith('desk-')
                clip = 'work' if desk else 'lounge'
                page.wait_for_function('() => window.fixtureReady === true')
                tag.and_(page.locator(f'[data-clip="{clip}"][data-sampled-clip="{clip}"][data-decoded="true"]')).wait_for(state='attached')
                page.wait_for_load_state('networkidle')
                page.evaluate('focusSeat()')
                # Camera orbit is measured from world +Z. The monitor is north (-Z)
                # of each desk chair; the sofa opens west (-X) into the room.
                # Derive expected bearings from these furniture directions, not Actor.backYaw.
                back = 0 if desk else 2
                for k in range(8):
                    if k:
                        page.evaluate('advanceBearing()')
                    relative = (3+k)%8
                    bearing = (relative+back)%8
                    try:
                        page.wait_for_function('''([bearing, sector, view, clip, station]) => {
                            const m = document.querySelector('#map').dataset;
                            const t = document.querySelector(`[data-station="${station}"].name-tag`).dataset;
                            return m.view === `face:${station}` && Number(m.rotation) === bearing &&
                                   Math.abs(Math.sin((Number(m.angle)-(bearing-3)*45)*Math.PI/360)) < .004 &&
                                   Number(m.span) < 3.46 && t.decoded === 'true' && t.sampledClip === clip &&
                                   Number(t.sector) === sector && t.view === view &&
                                   t.mirrored === String(sector > 4);
                        }''', arg=[bearing, relative, VIEWS[relative], clip, station], timeout=4500)
                    except Exception as error:
                        page.screenshot(path=output/f'failure-{theme}-{seat}-{bearing}.png')
                        raise AssertionError((theme, seat, bearing, tag.evaluate('e => ({...e.dataset})'), errors)) from error
                    data = page.evaluate('captureFixture()').split(',', 1)[1]
                    with Image.open(BytesIO(base64.b64decode(data))) as image:
                        image.save(output/f'{theme}-{seat}-{bearing}.png')
                        tile = image.crop((160, 101, 640, 401)).resize((260, 162), Image.Resampling.LANCZOS)
                    label = f'{theme} {seat} | orbit {bearing} | {VIEWS[relative]}'
                    for board, x, y in ((sheet, k, j+len(seats)*(theme=='night')),
                                        (boards[seat], k%4, k//4+2*(theme=='night'))):
                        x, y = x*TILE[0], y*TILE[1]
                        board.paste(tile, (x, y))
                        ImageDraw.Draw(board).text((x+4, y+164), label, fill='#eaeaea')
                    checked += 1
                print(f'{theme} {seat}: 8 decoded bearings', flush=True)
        assert not errors, errors
        assert checked == len(seats)*8*2
        sheet.save(output/'all-seats.png')
        for seat, board in boards.items():
            board.save(output/f'board-{seat}.png')
        print(f'{checked} rendered seat/bearing/lighting combinations', flush=True)
        browser.close()


if __name__ == '__main__':
    main(sys.argv[1], Path(sys.argv[2]))
