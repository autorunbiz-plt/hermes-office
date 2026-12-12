"""Queue and register original student characters. No provider calls or uploads."""
import argparse
import collections
import hashlib
import json
import re
import shutil
import sys
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw
from office import APP, DATA, atomic_json, starter_looks
from state import homes, read_record, roster

VIEWS = {
    'front': 'direct front, nose and chest face the camera',
    'front-three-quarter': 'front three-quarter, face visible, body and toes pointing diagonally toward screen right',
    'side': 'right-facing full side profile, nose and toes point directly to screen right',
    'rear-three-quarter': 'rear three-quarter, body and head point diagonally away toward screen right; show back of hair and shoulders; absolutely no eye, nose or mouth, even in silhouette',
    'back': 'directly from behind with shoe heels and back of head visible; absolutely no face',
}
CLIPS = {
    'idle': (1, 'standing in a neutral relaxed pose; this frame will be held with slow breathing'),
    'work': (2, 'seated on an invisible chair, both feet above the very bottom margin, elbows bent and hands typing on an imaginary keyboard; alternate the hand pressing down'),
    'walk': (4, 'continuous in-place walk cycle: left contact, passing, right contact, passing; feet and opposing arms alternate clearly'),
    'alert': (1, 'standing, visible body lean and one open hand lifted in a clear gesture, no floating icons or symbols'),
    'talk': (1, 'standing, one elbow bent and one open palm gesturing in conversation'),
}
ORDER = [('walk','front'), ('work','front')] + [(c,v) for v in VIEWS for c in CLIPS if (c,v) not in [('walk','front'), ('work','front')]]
CELL = (384,448)
STYLE = ('Detailed semi-realistic 2D game illustration with fine deliberate ink lines, adult proportions, '
         'subtle soft daylight, nuanced facial features and shaded fabric folds. Not chibi, clay, 3D or photoreal. '
         'Use the sample sheets only for drawing technique, never to copy their faces, clothes or poses. ')
STYLE_REFS = tuple(APP/'viewer'/'starters'/key/'design.webp' for key in ('hoodie','cardigan','scarf'))
MAX_CALLS = 40
Image.MAX_IMAGE_PIXELS = 24_000_000
JOB_RE = re.compile(r'([a-zA-Z0-9][a-zA-Z0-9_.-]{0,63})/([a-z-]+)\Z')


def emit(value):
    print(json.dumps(value, indent=2, ensure_ascii=False))


def asset(path):
    p = Path(path).expanduser().resolve()
    if not p.is_file() or p.stat().st_size > 48*1024*1024:
        raise ValueError('Choose an existing image smaller than 48 MB.')
    with Image.open(p) as source:
        if min(source.size) < 128 or max(source.size) > 8192 or getattr(source, 'n_frames', 1) != 1:
            raise ValueError('Use a still image, at least 128 pixels on each side and no more than 8192.')
        return source.convert('RGBA')


def matte(image):
    channel = image.getchannel('A')
    if channel.histogram()[0] > .05*image.width*image.height:
        image.putalpha(channel.point(lambda p: 0 if p < 10 else p))
        return image
    # Derived from the two-channel chroma key used on the original sprite pipeline.
    r,g,b = image.convert('RGB').split()
    key = ImageChops.subtract(ImageChops.darker(r,b),g)
    image.putalpha(key.point(lambda p: max(0, min(255, round((85-p)*255/49)))))
    if image.getchannel('A').histogram()[0] < .12*image.width*image.height:
        raise ValueError('Background must be genuinely transparent or a flat bright magenta for removal.')
    return image


def islands(alpha):
    mask = alpha.point(lambda x: 255 if x >= 95 else 0).resize((min(alpha.width,220),min(alpha.height,220)), Image.Resampling.NEAREST)
    w,h = mask.size
    xs = set(i for i,v in enumerate(mask.tobytes()) if v)
    components = []
    while xs:
        p = xs.pop(); q = [p]; n = 0
        while q:
            cur = q.pop(); n += 1
            x = cur % w
            for nxt in (cur-w, cur+w, cur-1 if x else -1, cur+1 if x+1<w else -1):
                if nxt in xs:
                    xs.remove(nxt);q.append(nxt)
        components.append(n)
    return sorted(components, reverse=True)


def subject(image):
    a = image.getchannel('A')
    bb = a.getbbox()
    if not bb or bb[2]-bb[0] < 24 or bb[3]-bb[1] < 42:
        raise ValueError('An expected cell has no complete subject.')
    if min(bb[0],bb[1],image.width-bb[2],image.height-bb[3]) < 2:
        raise ValueError('A subject touches the image/cell boundary. Leave blank gutters.')
    parts = islands(a)
    if not parts or parts[0] < 70 or (len(parts)>1 and parts[1] > parts[0]*.15):
        raise ValueError('A cell does not contain exactly one major connected subject.')
    return image.crop(bb)


def runs(values):
    starts = [i for i, v in enumerate(values) if v and (i == 0 or not values[i-1])]
    ends = [i for i, v in enumerate(values,1) if v and (i == len(values) or not values[i])]
    return list(zip(starts, ends))


def cut_rows(image, counts):
    # Find measured clean gaps first; do not resize a source grid as a whole.
    ink = image.getchannel('A').point(lambda x: 255 if x>75 else 0)
    w,h = ink.size
    ys = [xy for xy in runs([ink.crop((0,j,w,j+1)).getbbox() is not None for j in range(h)]) if xy[1]-xy[0]>15]
    if len(ys) != len(counts):
        raise ValueError(f'Expected {len(counts)} clearly separated rows, found {len(ys)}.')
    rows = []
    for (y0,y1), count in zip(ys,counts):
        xs = [xy for xy in runs([ink.crop((i,y0,i+1,y1)).getbbox() is not None for i in range(w)]) if xy[1]-xy[0]>13]
        if len(xs) != count:
            raise ValueError(f'Expected {count} separated frames in this row, found {len(xs)}.')
        frames = []
        for x0,x1 in xs:
            if x0<3 or y0<3 or x1>w-3 or y1>h-3:
                raise ValueError('A figure is clipped by the canvas.')
            frames.append(subject(image.crop((x0-3,y0-3,x1+3,y1+3))))
        rows.append(frames)
    return rows


def normalize(frames, seated):
    w,h = CELL
    scale = min((w-24)/max(f.width for f in frames),(h-34)/max(f.height for f in frames))
    out = Image.new('RGBA',(w*len(frames),h)); registers=[]
    for i, im in enumerate(frames):
        body = im.resize((round(im.width*scale),round(im.height*scale)), Image.Resampling.LANCZOS)
        x,y = (w-body.width)//2,h-14-body.height
        out.alpha_composite(body,(w*i+x,y))
        registers.append(dict(top=y,bottom=y+body.height,pose='SEATED' if seated else 'STANDING',seat_y=None))
    return out, registers


def job_dir(ident):
    if not re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}', ident):
        raise ValueError('Invalid profile name.')
    return DATA/'designs'/ident


def profile_for(label):
    from state import sample
    profiles = roster(homes()[0])
    exact = [i for i,_ in profiles if i.casefold()==label.casefold()]
    if len(exact)==1:
        return exact[0]
    matches = [i for i,p in profiles if sample(i,p,time.time())['name'].casefold()==label.casefold()]
    if len(matches)!=1:
        raise ValueError('Use the exact profile name from My agents (use default for Main).')
    return matches[0]


def new(args):
    ident = profile_for(args.agent)
    root = job_dir(ident)
    if (root/'queue.json').exists() and not args.replace:
        raise ValueError('A design already exists. Resume it, or use --replace after the student asks to start over.')
    root.mkdir(parents=True,exist_ok=True)
    token = 'custom-'+hashlib.sha256(f'{ident}:{time.time_ns()}'.encode()).hexdigest()[:20]
    spec = dict(ident=ident,look=token,calls=0,paused=False,approved_sheet=False,describe=args.describe,photo=bool(args.photo),created=time.time(),
                jobs={c+'-'+v:dict(clip=c,view=v,state='queued',tries=0,moderation=0,failures=[]) for c,v in ORDER})
    if args.photo:
        # Decode and re-encode to drop original metadata; never place photos under the web root.
        image = asset(args.photo); image.thumbnail((1400,1400)); image.save(root/'reference.png')
    else:
        (root/'reference.png').unlink(missing_ok=True)
    atomic_json(root/'queue.json', spec)
    next_job(ident)


def load(ident):
    root = job_dir(ident)
    spec = read_record(root/'queue.json')
    if not spec:
        raise ValueError('No design job for this profile. Use new first.')
    return root,spec


def select(compound):
    m = JOB_RE.fullmatch(compound)
    if not m:
        raise ValueError('Use the job ID printed by next.')
    r,s = load(m[1]); key=m[2]
    if key != 'sheet' and key not in s['jobs']:
        raise ValueError('Unknown job ID.')
    return r,s,key


def next_job(ident):
    root, spec = load(ident)
    if spec['paused']:
        emit({'state':'paused','reason':spec.get('pause_reason'),'resume':f'design.py resume {ident}'})
        return
    if spec.get('pending'):
        emit(spec['pending'])
        return
    queued = [(c+'-'+v,spec['jobs'][c+'-'+v]) for c,v in ORDER if spec['jobs'][c+'-'+v]['state']=='queued']
    permitted = spec['calls'] < MAX_CALLS
    if not spec['approved_sheet'] and permitted and spec.get('sheet_failed', 0)<3:
        key = 'sheet'
        prompt = ('Create one original adult game-character design sheet for a calm isometric office. '
                  'Exactly 2 x 2 clearly separated full bodies: front standing, rear standing, '
                  'right side standing, right side seated in invisible chair; read row by row. Same outfit, marks and scale. '
                  'Solid bright magenta #ff00ff background, no shadows, text, props or grid. ' + STYLE)
        prompt += ('Use the FIRST reference, the supplied photo, only as a likeness guide; redraw it as an illustration.' if spec['photo'] else 'Character: '+(spec.get('describe') or ''))
        if spec.get('sheet_note'): prompt += '\nLatest feedback: '+spec['sheet_note']
        refs = ([str(root/'reference.png')] if spec['photo'] else []) + [str(p) for p in STYLE_REFS]
    elif spec['approved_sheet'] and queued and permitted:
        key,job = queued[0]; clip,view = job['clip'],job['view']; count,action = CLIPS[clip]
        prompt = (f'Exactly one horizontal row of {count} full-body animation frame(s) of the single character in the approved reference. '
                  f'Each frame has a generous blank margin and exactly one subject. Camera stays fixed: {VIEWS[view]}. Action: {action}. '
                  'Keep the outfit exactly as on the approved reference, including all colors and details. '
                  'True transparency or completely flat chroma magenta #ff00ff, including gaps between limbs and all edges. '
                  'No cast shadows, text, props, logos, grid lines, motion streaks or icons. Use equal subject scale and consistent baseline. '
                  'Use the FIRST reference as the identity and outfit. ' + STYLE)
        if job['failures']: prompt+='\nLast review: '+job['failures'][-1]
        refs = [str(root/'approved-sheet.png'), *(str(p) for p in STYLE_REFS)]
        other = next((n for n,j in spec['jobs'].items() if j['state']=='approved' and j['view']==view),None)
        if other: refs.append(str(root/(other+'.png')))
    else:
        summary = dict(state='complete' if spec['approved_sheet'] else 'not_complete',image_calls=spec['calls'],
                       strips=sum(j['state']=='approved' for j in spec['jobs'].values()),
                       remaining=[k for k,j in spec['jobs'].items() if j['state']!='approved'], seconds=round(time.time()-spec['created']))
        if not spec.get('reported'):
            spec['reported']=True; atomic_json(root/'queue.json',spec); emit(summary)
        else: emit({'state':'already_reported'})
        return
    output = dict(state='generate',job=ident+'/'+key, prompt=prompt, reference_image_urls=refs,
                  aspect_ratio='square' if key=='sheet' else 'landscape', output_path=str(root/(key+'-input.png')))
    spec['pending']=output; spec['calls']+=1
    if key!='sheet': spec['jobs'][key]['tries']+=1
    atomic_json(root/'queue.json',spec); emit(output)


def add(compound, path):
    root,spec,key = select(compound)
    pending = spec.get('pending',{})
    if pending.get('job') != compound or pending.get('state')!='generate':
        raise ValueError('This is not the outstanding generation job.')
    try:
        image=asset(path)
        if key=='sheet':
            cut_rows(matte(image.copy()),[2,2]);image.save(root/'sheet.png')
            spec['pending']=dict(state='user_review',job=compound,image=str(root/'sheet.png'))
        else:
            clip=spec['jobs'][key]['clip']; count=CLIPS[clip][0]
            frames=cut_rows(matte(image),[count])[0]
            atlas,register=normalize(frames,clip=='work')
            atlas.save(root/(key+'.png'))
            atomic_json(root/(key+'.json'),register)
            spec['pending']=dict(state='vision_review',job=compound,image=str(root/(key+'.png')))
        atomic_json(root/'queue.json',spec);emit(spec['pending'])
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        fail(compound,'quality',str(exc))
        raise ValueError('Image failed validation: '+str(exc)) from exc


def review(compound):
    root,spec,key=select(compound)
    p=spec.get('pending',{})
    if p.get('job')!=compound or p.get('state') not in ('user_review','vision_review'):
        raise ValueError('No draft image is waiting for review.')
    if key=='sheet':
        emit(dict(**p,question='Show the design sheet to the student. Ask: Does this look right, or what should change? Do not approve on their behalf.'))
    else:
        j=spec['jobs'][key]
        questions=['One complete character per frame with no extra props, clipping or shadow?',
                   'Exactly the same outfit, hair and likeness as the approved sheet?', f'All frames match {VIEWS[j["view"]]}?',
                   'Rear angles: no eyes, nose or mouth visible in any cell?', f'Does this read as {CLIPS[j["clip"]][1]}?']
        if j['clip']=='work':questions.append('Is every cell seated? Measure each seat contact Y from the top of its 448px cell, as a pixel number.')
        emit(dict(**p,reference=str(root/'approved-sheet.png'),questions=questions))


def publish(root, spec, key, registers, mirrored):
    look=spec['look']; folder=DATA/'sprites'/look;folder.mkdir(parents=True,exist_ok=True)
    manifest=read_record(folder/'manifest.json'); manifest.setdefault('clips',{})
    j=spec['jobs'][key]
    source=root/(key+'.png'); digest=hashlib.sha256(source.read_bytes()).hexdigest()[:16]
    file=f'{key}-{digest}.webp'
    with Image.open(source) as im: im.save(folder/file,lossless=True)
    manifest['clips'].setdefault(j['clip'],{})[j['view']]=dict(file=file,frames=registers,mirrored=mirrored)
    atomic_json(folder/'manifest.json',manifest)
    if all('front' in manifest['clips'].get(c,{}) for c in ('walk','work')):
        looks = read_record(DATA/'looks.json')
        # Do not steal a look manually changed after the new design first activated.
        if not spec.get('activated'):
            looks[spec['ident']]=look;atomic_json(DATA/'looks.json',looks);spec['activated']=True


def approve(compound, seats, flipped):
    root,spec,key = select(compound)
    p=spec.get('pending',{})
    if p.get('job')!=compound or p.get('state') not in ('user_review','vision_review'):
        raise ValueError('Add and review the image first.')
    if key=='sheet':
        shutil.copyfile(root/'sheet.png',root/'approved-sheet.png');spec['approved_sheet']=True
        (root/'reference.png').unlink(missing_ok=True)
    else:
        registers=json.loads((root/(key+'.json')).read_text(encoding='utf-8'))
        if spec['jobs'][key]['clip']=='work':
            try: pixels=[int(v) for v in (seats or '').split(',')]
            except ValueError: pixels=[]
            if len(pixels)!=len(registers) or any(not r['top']+int((r['bottom']-r['top'])*.35)<v<r['bottom']-18 for r,v in zip(registers,pixels)):
                raise ValueError('Confirm seated pose with --seat-y 275,277 (one measured pixel value per cell).')
            for r,v in zip(registers,pixels):r['seat_y']=v
        publish(root,spec,key,registers,flipped);spec['jobs'][key]['state']='approved'
    spec.pop('pending');atomic_json(root/'queue.json',spec)
    emit({'approved':compound,'visible_in_office':bool(spec.get('activated'))})


def fail(compound, kind, reason):
    root,spec,key=select(compound)
    if spec.get('pending',{}).get('job')!=compound:
        raise ValueError('No matching job is outstanding.')
    reason=reason.strip()[:400]
    spec.pop('pending')
    if kind=='quota':
        spec.update(paused=True,pause_reason=reason)
        if key!='sheet':spec['jobs'][key]['tries']-=1
    elif key=='sheet':
        spec['sheet_failed']=spec.get('sheet_failed',0)+1;spec['sheet_note']=reason
        if kind=='moderation':
            spec['sheet_moderation']=spec.get('sheet_moderation',0)+1
            if spec['sheet_moderation']>=2:spec['sheet_failed']=3
    else:
        job=spec['jobs'][key];job['failures'].append(reason)
        if kind=='moderation':job['moderation']+=1
        if job['tries']>=3 or job['moderation']>=2:job['state']='fallback'
    atomic_json(root/'queue.json',spec);emit({'recorded':compound,'kind':kind,'paused':spec['paused']})


def looks_command(args):
    ready = starter_looks(APP/'viewer'/'starters')
    if args.command=='looks': emit({'looks':ready});return
    ident=profile_for(args.agent)
    available=[s['id'] for s in ready]
    if args.look not in available and not (re.fullmatch('custom-[a-f0-9]{20}',args.look) and (DATA/'sprites'/args.look/'manifest.json').is_file()):
        raise ValueError('Choose an available look from design.py looks.')
    values=read_record(DATA/'looks.json');values[ident]=args.look;atomic_json(DATA/'looks.json',values)
    emit({'profile':ident,'look':args.look})


def main():
    p=argparse.ArgumentParser(description=__doc__); sub=p.add_subparsers(dest='command',required=True)
    a=sub.add_parser('new');a.add_argument('agent');m=a.add_mutually_exclusive_group(required=True);m.add_argument('--describe');m.add_argument('--photo');a.add_argument('--replace',action='store_true')
    for action in ('next','resume','show'):
        a=sub.add_parser(action);a.add_argument('agent')
    for action in ('add','review','approve','fail'):
        a=sub.add_parser(action);a.add_argument('job')
        if action=='add':a.add_argument('image')
        if action=='approve':a.add_argument('--seat-y');a.add_argument('--mirror',action='store_true')
        if action=='fail':a.add_argument('kind',choices=('quality','moderation','quota','error'));a.add_argument('reason')
    sub.add_parser('looks');a=sub.add_parser('choose');a.add_argument('agent');a.add_argument('look')
    a=p.parse_args()
    try:
        if a.command=='new':new(a)
        elif a.command in ('looks','choose'):looks_command(a)
        elif a.command=='add':add(a.job,a.image)
        elif a.command=='review':review(a.job)
        elif a.command=='approve':approve(a.job,a.seat_y,a.mirror)
        elif a.command=='fail':fail(a.job,a.kind,a.reason)
        else:
            i=profile_for(a.agent);root,s=load(i)
            if a.command=='show':emit(s)
            elif a.command=='resume':s['paused']=False;atomic_json(root/'queue.json',s);next_job(i)
            else:next_job(i)
        return 0
    except (OSError,ValueError,Image.DecompressionBombError) as exc:
        print(str(exc),file=sys.stderr);return 1


if __name__=='__main__':sys.exit(main())
