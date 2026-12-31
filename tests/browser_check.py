"""Chrome evidence against an isolated installed Office."""
import json
from io import BytesIO
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import sys
import time
from playwright.sync_api import sync_playwright


def main(url, status_file, output):
    output.mkdir(exist_ok=True,parents=True)
    work='.name-tag[data-profile="default"]'
    rest='.name-tag[data-profile="Builder"]'
    errors=[]; traffic=[]; severe=[]
    before=status_file.read_text()
    def set_status(active=0,pid=None):
        simulated=json.loads(before)
        simulated.update(updated_at=time.time(),active_agents=active)
        if pid is not None:simulated['pid']=pid
        status_file.write_text(json.dumps(simulated))
    try:
        with sync_playwright() as p:
            # Benchmark the student browser with a real compositor. On macOS the
            # headless scheduler can miss 60 Hz even on a blank visible page.
            b=p.chromium.launch(channel='chrome',headless=False,args=['--enable-gpu','--ignore-gpu-blocklist','--window-size=1920,1080'])
            def observe(page):
                strips=set()
                def response(r):
                    if r.status>=400:severe.append((r.status,r.url))
                    if r.ok and '/starters/' in r.url and r.url.endswith('.webp'):strips.add(r.url)
                page.on('response',response)
                page.on('pageerror',lambda e:errors.append(str(e)))
                page.on('request',lambda r:traffic.append(r.url) if not r.url.startswith(url+'/') else None)
                def console(message):
                    text=message.text
                    if message.type=='error' or 'Content Security Policy' in text or text.startswith(('Office: unusable ','Office: invalid ')):
                        severe.append((text,message.location.get('url')))
                page.on('console',console)
                return strips
            def loaded(page,strips,idents):
                for ident in idents:
                    prefix=f'{url}/starters/{ident}/'
                    target=time.monotonic()+18
                    def count():return sum(s.startswith(prefix) for s in strips)
                    while count()<30 and time.monotonic()<target:page.wait_for_timeout(75)
                    assert count()==30,(ident,count(),severe)
            def fixture(context,eager=True,hour=12):
                page=context.new_page();strips=observe(page)
                # Derive the timestamp from the browser's civil time, not the test runner's time zone.
                page.clock.set_fixed_time(page.evaluate('(hour) => { const d=new Date(); d.setHours(hour,0,0,0); return d.toISOString(); }',hour))
                page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url+'/') else r.abort())
                page.goto(url,wait_until='networkidle')
                assert page.evaluate('() => new Date().getHours()')==hour
                page.wait_for_function('() => document.querySelector("canvas,#map .glError")',timeout=12000)
                assert page.locator('canvas').is_visible(), page.locator('#map').evaluate('e => ({html:e.innerText,w:e.clientWidth,h:e.clientHeight})')
                if eager:loaded(page,strips,('hoodie','cardigan'))
                page.wait_for_load_state('networkidle')
                return page
            def counts(page,*values):
                page.wait_for_function('(v) => ["working","idle","offline"].every((k,i) => Number(document.getElementById(k).textContent) === v[i])', arg=values)
            def painted(page,key,clip):
                node=page.locator(key+f'[data-clip="{clip}"][data-decoded="true"]:visible');node.wait_for(timeout=15000);return node
            def sector(page,n):
                page.wait_for_function('n => Number(document.querySelector("#map").dataset.rotation)===n',arg=n)
                page.wait_for_function('n => Math.abs(Math.sin((Number(document.querySelector("#map").dataset.angle)-(n-3)*45)*Math.PI/360))<.004',arg=n)
            def close_fit(page):
                # Compare against the Phase 1 plinth fit at this actual canvas size.
                fit=page.locator('#map').evaluate('e => ({w:e.clientWidth,h:e.clientHeight,span:Number(e.dataset.span),view:e.dataset.view})')
                old=max((8.85+8.18)*.707107*.573576*1.04+3.3*.819152*1.04,(8.85+8.18)*.707107*1.12*fit['h']/fit['w'])
                assert fit['view']=='all' and old/fit['span']>1.17,fit
                print(f"Default camera: {fit['w']}×{fit['h']} canvas, {old/fit['span']:.3f}× Phase 1 scale.",flush=True)
                return fit['span']
            def fps(page,label):
                reading=page.evaluate('''async () => {
                    const map=document.querySelector('#map'), canvas=map.querySelector('canvas'), gl=canvas.getContext('webgl2');
                    const info=gl.getExtension('WEBGL_debug_renderer_info');
                    const started=performance.now(), initial=Number(map.dataset.frame);
                    await new Promise(r=>setTimeout(r,4000));
                    return {fps:(Number(map.dataset.frame)-initial)*1000/(performance.now()-started), buffer:[canvas.width,canvas.height], gpu:info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):null};
                }''')
                print(f'{label}: {json.dumps(reading)}',flush=True)
                return reading
            phone_settings={**p.devices['iPhone 13'],'viewport':{'width':390,'height':844}}
            phone=b.new_context(**phone_settings,reduced_motion='reduce');mobile=fixture(phone,False)
            assert mobile.evaluate('() => [innerWidth,innerHeight]')==[390,844]
            painted(mobile,work,'work');painted(mobile,rest,'lounge');counts(mobile,1,1,0)
            assert mobile.evaluate('() => document.documentElement.scrollWidth <= window.innerWidth')
            close_fit(mobile)
            mobile.screenshot(path=output/'phone.png',scale='css');phone_fps=fps(mobile,'390x844 iPhone 13 emulation')
            assert phone_fps['buffer'][0]*phone_fps['buffer'][1]<=1_320_000
            touch=phone.new_cdp_session(mobile);box=mobile.locator('canvas').bounding_box();x=round(box['x']+box['width']/2);y=round(box['y']+box['height']/2)
            touch.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x-34,'y':y,'id':1},{'x':x+34,'y':y,'id':2}]})
            touch.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x-53,'y':y-10,'id':1},{'x':x+53,'y':y+10,'id':2}]})
            mobile.wait_for_function("() => document.querySelector('#map').dataset.quality==='gesture'")
            touch.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
            mobile.wait_for_function("() => document.querySelector('#map').dataset.quality==='full'")
            mobile.get_by_role('button',name='Fit all').click()
            mobile.evaluate('''() => {const canvas=document.querySelector('#map canvas'), ext=canvas.getContext('webgl2').getExtension('WEBGL_lose_context'); window.recoveryCanvas=canvas; setTimeout(()=>ext.loseContext(),150); canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),750),{once:true});}''')
            mobile.locator('.glError:visible').wait_for();mobile.locator('.glError:visible').wait_for(state='hidden');painted(mobile,work,'work')
            assert mobile.evaluate("document.querySelector('#map canvas')===window.recoveryCanvas")
            mobile.get_by_role('button',name='Expand My agents').click();mobile.locator('#agents [data-profile="default"]').click();assert mobile.locator('#agent-status').is_visible()
            phone.close()
            desktop=b.new_context(viewport={'width':1920,'height':1080},reduced_motion='reduce',accept_downloads=True)
            page=fixture(desktop)
            painted(page,work,'work');assert not page.locator('dialog[open], .glError:visible').count()
            painted(page,rest,'lounge');counts(page,1,1,0)
            assert page.locator('.officeFooter a').get_attribute('href')=='https://autorunbiz.com/hermes-office'
            assert page.locator('#agent-status').text_content()=='Working' and page.locator('#agent-model').text_content()=='demo-model'
            assert page.locator('#map').get_attribute('data-pitch')=='35.00'
            assert page.locator('#map').get_attribute('data-quality')=='full'
            default_span=close_fit(page)
            page.screenshot(path=output/'day.png');desktop_fps=fps(page,'1920x1080 Chrome desktop')
            night=fixture(b.new_context(viewport={'width':1440,'height':900},reduced_motion='reduce'),hour=23)
            painted(night,work,'work');painted(night,rest,'lounge');assert night.evaluate('document.documentElement.scrollWidth<=innerWidth')
            night.screenshot(path=output/'night.png');night.context.close()
            sectors=set()
            for i in range(1,9):
                page.get_by_role('button',name='Rotate right').click()
                n=(3+i)%8;sector(page,n)
                tag=painted(page,work,'work')
                s=tag.get_attribute('data-sector');v=tag.get_attribute('data-view');m=tag.get_attribute('data-mirrored')
                assert (v is not None and m is not None and s is not None and int(s)==n),(s,n,v,m)
                sectors.add((s,v,m))
                if i==4:page.screenshot(path=output/'04-rear-bearing.png')
            assert len(sectors)==8 and len({v for s,v,m in sectors})==5 and sum(m=='true' for s,v,m in sectors)==3,sectors
            typing=painted(page,work,'work');frame=typing.get_attribute('data-anim-frame')
            page.wait_for_function('old => document.querySelector(\'[data-profile="default"].name-tag\').dataset.animFrame!==old',arg=frame)
            print('Decoded typing: eight bearings, five authored strips, three mirrors, frame changed.',flush=True)
            page.reload(wait_until='networkidle');assert not page.locator('.glError:visible').count()
            page.locator('#agents [data-profile="default"]').click();assert page.locator('#agent-status').text_content()=='Working'
            page.get_by_role('button',name='Close agent details').click()
            set_status(1);counts(page,2,0,0)
            painted(page,rest,'walk');page.screenshot(path=output/'walk-to-desk.png')
            painted(page,rest,'work')
            set_status(pid=2147483600);counts(page,1,0,1);painted(page,rest,'walk')
            page.screenshot(path=output/'offline.png')
            page.locator(rest).wait_for(state='hidden',timeout=15000)
            with page.expect_download() as ticket:page.get_by_role('button',name='Share picture',exact=True).click()
            ticket.value.save_as(output/'share.png');assert (output/'share.png').read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
            page.get_by_role('button',name='Zoom out',exact=True).click()
            page.wait_for_function('span => Number(document.querySelector("#map").dataset.span)>span*1.18',arg=default_span)
            page.get_by_role('button',name='Fit all',exact=True).click()
            page.wait_for_function('span => Math.abs(Number(document.querySelector("#map").dataset.span)-span)<.05',arg=default_span)
            page.get_by_role('button',name='Full screen',exact=True).click();page.get_by_role('button',name='Exit full screen',exact=True).wait_for();page.get_by_role('button',name='Exit full screen',exact=True).click()
            page.wait_for_function("() => !document.querySelector('.floor').classList.contains('isFull')")
            assert not page.locator('.floor').evaluate("e => e.classList.contains('isFull')")

            # Use the installed renderer and real textures; only the status records
            # are synthetic. One standing agent per capture keeps pose and scale fixed.
            lineup=desktop.new_page();strips=observe(lineup)
            lineup.add_init_script("localStorage.setItem('office-welcome-v1','1')")
            looks=lineup.request.get(url+'/starters/catalog.json').json()['looks']
            current=looks[0]
            def supply(route):
                route.fulfill(json={'agents':[{'id':'default','name':current['name'],'status':'offline',
                    'model':None,'last_active':None,'look':current['id']}],'extra':0})
            lineup.route(url+'/api/state',supply)
            lineup.goto(url,wait_until='networkidle');counts(lineup,0,0,1)
            board=Image.new('RGB',(1218,1080),'#303030');ink=ImageDraw.Draw(board)
            font='/System/Library/Fonts/Supplemental/Arial.ttf'
            ink.text((18,16),'HERMES OFFICE  /  SIX STARTER LOOKS',font=ImageFont.truetype(font,24),fill='#f1f1f1')
            ink.text((18,51),'Front idle · real in-room Chrome captures',font=ImageFont.truetype(font,17),fill='#c6c6c6')
            for i,current in enumerate(looks):
                tag=painted(lineup,work,'idle');tag.get_by_text(current['name'],exact=True).wait_for()
                loaded(lineup,strips,(current['id'],));lineup.wait_for_load_state('networkidle')
                if not i:
                    lineup.locator('#agents [data-profile="default"]').click()
                    lineup.wait_for_function('() => Number(document.querySelector("#map").dataset.span)<3.46')
                    for _ in range(8):
                        if tag.get_attribute('data-view')=='front':break
                        n=(int(lineup.locator('#map').get_attribute('data-rotation'))+1)%8
                        lineup.get_by_role('button',name='Rotate right').click();sector(lineup,n)
                    assert tag.get_attribute('data-view')=='front'
                tag=lineup.locator(work+'[data-clip="idle"][data-view="front"][data-decoded="true"]:visible')
                tag.wait_for();label=tag.bounding_box();bounds=lineup.locator('#map canvas').bounding_box()
                assert label and bounds
                # A fixed front-bearing crop of the scene, not the picker mugshot.
                x=label['x']+label['width']/2;y=label['y']+label['height']+1
                width,height=390,455
                assert bounds['x']<=x-width/2 and x+width/2<=bounds['x']+bounds['width']
                assert bounds['y']<=y and y+height<=bounds['y']+bounds['height']
                tile=lineup.screenshot(clip={'x':x-width/2,'y':y,'width':width,'height':height})
                left=18+i%3*400;top=84+i//3*490
                board.paste(Image.open(BytesIO(tile)).convert('RGB'),(left,top))
                ink.text((left+1,top+462),current['name'],font=ImageFont.truetype(font,19),fill='#f1f1f1')
            board.save(output/'05-starters-front-idle-in-room.png')
            print(f'In-room front idle: {len(looks)} starters, {len(strips)} distinct strip responses.',flush=True)
            lineup.close()
            assert not errors and not traffic and not severe, (errors,traffic,severe)
            print('Chrome browser: desktop + iPhone 13, walk, rest, offline, share and full screen; zero page errors, external requests or CSP violations.',flush=True)
            b.close()
            assert desktop_fps['fps']>=59, f"Missed the 60 FPS desktop target: {desktop_fps['fps']:.2f} FPS"
    finally:status_file.write_text(before)


if __name__=='__main__':main(sys.argv[1],Path(sys.argv[2]),Path(sys.argv[3]))
