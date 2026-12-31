"""Capture each shipped look and pose in the real room at eight bearings, by day and night."""
import base64
from io import BytesIO
from pathlib import Path
import sys
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

LOOKS=('hoodie','cardigan','scarf','overalls','pullover','robot')
CLIPS=('work','lounge','idle','walk','alert','talk')
ROOT=Path(__file__).resolve().parents[1]

def main(url,output):
    output.mkdir(parents=True,exist_ok=True)
    checked=0
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome',args=['--enable-gpu','--ignore-gpu-blocklist'])
        context=browser.new_context(viewport={'width':800,'height':550},device_scale_factor=1)
        page=context.new_page();errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type in ('warning','error') else None)
        def send_art(r):
            leaf=r.request.url.split('/starters/',1)[1]
            r.fulfill(path=ROOT.parent/'viewer'/'starters'/leaf)
        page.route('**/starters/**',send_art)
        sample='document.querySelector(".name-tag").dataset'
        for theme,hour in [('day',12),('night',23)]:
            page.clock.set_fixed_time(page.evaluate('(hour) => { const d=new Date(); d.setHours(hour,0,0,0); return d.toISOString(); }',hour))
            page.goto(url+'/tests/turntable.html',wait_until='networkidle')
            assert page.evaluate('() => new Date().getHours()')==hour
            tag=page.locator('.name-tag').first
            page.wait_for_function(f'() => {sample}.decoded==="true"');page.evaluate('zoomFixture()')
            page.wait_for_function('() => {const m=document.querySelector("#map").dataset;return m.view==="all"&&Number(m.rotation)===3&&Number(m.span)>5;}')
            bearing=3
            for look in LOOKS:
                board=Image.new('RGB',(1600,1128),'#25282f');ink=ImageDraw.Draw(board)
                for j,clip in enumerate(CLIPS):
                    page.evaluate('([look,clip,i]) => setFixture(look,clip,i)',[look,clip,1 if clip in ('work','walk') else 0])
                    for k in range(8):
                        if k:
                            page.evaluate('advanceBearing()');bearing=(bearing+1)%8
                        try:
                            page.wait_for_function('([bearing,clip]) => {const m=document.querySelector("#map").dataset,t=document.querySelector(".name-tag").dataset;return Number(m.rotation)===bearing && Number(t.sector)===(bearing-window.fixtureYawOctant+8)%8 && t.sampledClip===clip && Math.abs(Math.sin((Number(m.angle)-(bearing-3)*45)*Math.PI/360))<.006;}',arg=[bearing,clip],timeout=9000)
                        except Exception as error:
                            raise AssertionError((theme,look,clip,bearing,tag.evaluate('e => ({...e.dataset})'),errors)) from error
                        # Every starter strip is drawn facing screen right; only sectors 5-7 flip.
                        sector=(bearing-page.evaluate('fixtureYawOctant'))%8
                        mirrored=tag.get_attribute('data-mirrored')
                        assert mirrored==str(sector>4).lower(), (theme,look,clip,bearing,sector,mirrored)
                        data=page.evaluate('captureFixture()').split(',',1)[1]
                        with Image.open(BytesIO(base64.b64decode(data))) as src:
                            tile=src.copy();tile.thumbnail((200,150));board.paste(tile,(k*200, j*188+8))
                        ink.text((k*200+6,j*188+170),f'{clip} / {bearing} / {tag.get_attribute("data-view")}',fill='#eaeaea');checked+=1
                board.save(output/f'{theme}-{look}.png');print(f'{theme} {look}: 48 views',flush=True)
        assert not errors,errors
        browser.close()
    print(f'{checked} rendered pose/bearing combinations',flush=True)

if __name__=='__main__':main(sys.argv[1],Path(sys.argv[2]))
