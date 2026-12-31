import io
import importlib.util
import os
import tempfile
import unittest
import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from PIL import Image,ImageDraw
import bootstrap
import design
import office
import state
from fixtures import profile,schema_text

SCRATCH=Path(os.environ['OFFICE_TEST_TMP'])


class Cases(unittest.TestCase):
    def test_windows_path_override(self):
        with patch.object(state.os,'name','nt'), patch.dict(os.environ,{'LOCALAPPDATA':r'C:\Profile Data\Local'},clear=True):
            self.assertEqual(state.home_path(),r'C:\Profile Data\Local\hermes')
            with patch.dict(os.environ,{'HERMES_HOME':r'D:\Another Home'}):
                self.assertEqual(state.home_path(),r'D:\Another Home')

    def test_wsl_detection(self):
        with patch.object(office.platform,'system',return_value='Linux'), patch.object(office.platform,'release',return_value='6.6-microsoft-standard-WSL2'):
            self.assertTrue(office.wsl())
        with patch.object(office.platform,'system',return_value='Darwin'):
            self.assertFalse(office.wsl())

    def test_missing_and_stale_profiles(self):
        with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
            p=Path(tmp)
            self.assertEqual(state.roster(p),[])
            profile(p,schema_text(),'stale',os.getpid(),'Studio')
            row = state.sample('default',p,__import__('time').time())
            self.assertEqual((row['name'],row['status']),('Studio','unknown'))
            self.assertEqual(set(row),{'id','name','status','model','last_active'})
            self.assertEqual(row['model'],'demo-model')
            self.assertNotIn('private',str(row))
            (p/'profiles'/'not-an-agent').mkdir(parents=True)
            self.assertEqual(len(state.roster(p)),1)

    def test_shared_gateway_does_not_misattribute_work(self):
        import json,time
        with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
            p=Path(tmp); child=p/'profiles'/'Builder'; now=time.time()
            profile(p,schema_text(),'working',os.getpid())
            profile(child,schema_text(),'idle',os.getpid())
            (child/'gateway_state.json').unlink()
            marker=state.read_record(p/'gateway_state.json');marker['served_profiles']=['default','Builder']
            self.assertEqual(state.sample('default',p,now,marker)['status'],'working')
            self.assertEqual(state.sample('Builder',child,now,marker)['status'],'unknown')
            marker['active_agents']=0
            self.assertEqual(state.sample('Builder',child,now,marker)['status'],'idle')

    def test_untrusted_schema(self):
        import sqlite3,time
        from contextlib import closing
        with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
            p=Path(tmp)/'state.db'
            with closing(sqlite3.connect(p)) as db, db:
                db.executescript("CREATE TABLE sample(value TEXT); INSERT INTO sample VALUES ('sensitive'); CREATE VIEW sessions AS SELECT value AS model,2 AS started_at FROM sample;")
            self.assertFalse(state.db_snapshot(p,os.getpid(),time.time()))

    def test_asset_frame_count_and_background(self):
        im=Image.new('RGBA',(540,260)); mark=ImageDraw.Draw(im)
        mark.rectangle((31,33,110,219),fill='#825939');mark.rectangle((303,32,382,218),fill='#825939')
        frames=design.cut_rows(design.matte(im.copy()),[2])[0]
        atlas, regs=design.normalize(frames,True)
        self.assertEqual(atlas.size,(768,448))
        self.assertTrue(all(r['pose']=='SEATED' for r in regs))
        self.assertEqual(atlas.getchannel('A').getpixel((0,0)),0)
        with self.assertRaises(ValueError):design.cut_rows(im,[1])
        with self.assertRaises(ValueError):design.matte(Image.new('RGBA',(300,300),'#999'))

    def test_shipped_starter_atlases_and_incomplete_picker_gate(self):
        import json,shutil
        from PIL import ImageChops
        root=office.STATIC/'starters'
        looks=office.starter_looks(root)
        self.assertEqual([x['id'] for x in looks],['hoodie','cardigan','scarf','overalls','pullover','robot'])
        for look in looks:
            folder=root/look['id']; manifest=json.loads((folder/'manifest.json').read_text())['clips']
            self.assertEqual(len(list(folder.glob('*.webp'))),31)  # 30 strips + design
            for clip,bearings in manifest.items():
                for angle,strip in bearings.items():
                    with self.subTest(look=look['id'],clip=clip,angle=angle), Image.open(folder/strip['file']) as atlas:
                        n=len(strip['frames']);w,h=design.CELL
                        self.assertEqual(atlas.size,(n*w,h));self.assertEqual(atlas.mode,'RGBA')
                        cells=[atlas.crop((i*w,0,(i+1)*w,h)) for i in range(n)]
                        for cell in cells:
                            alpha=cell.getchannel('A');bounds=alpha.getbbox()
                            self.assertIsNotNone(bounds)
                            assert bounds is not None
                            left,top,right,bottom=bounds
                            self.assertTrue(0<left<right<w and 0<top<bottom<h)
                            self.assertEqual(sum(size>120 for size in design.islands(alpha)),1)
                        for i in range(1,n):
                            self.assertIsNotNone(ImageChops.difference(cells[i-1].getchannel('A'),cells[i].getchannel('A')).getbbox())
    def test_starter_strips_face_the_renderer_direction(self):
        # Starter art is drawn like design.py asks: oblique and side views point to screen right,
        # which is the renderer's unmirrored direction. A true flag flips sitters away from their
        # monitor or sofa front and makes walkers move backwards.
        import json
        root=office.STATIC/'starters'
        for look in office.starter_looks(root):
            clips=json.loads((root/look['id']/'manifest.json').read_text())['clips']
            for clip,bearings in clips.items():
                for angle,strip in bearings.items():
                    with self.subTest(look=look['id'],clip=clip,angle=angle):
                        self.assertIs(strip.get('mirrored'),False)
        self.assertIn('screen right',design.VIEWS['side'])

    def test_starter_picker_gate(self):
        import json,shutil
        root=office.STATIC/'starters'
        with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
            fixture=Path(tmp);shutil.copyfile(root/'catalog.json',fixture/'catalog.json')
            folder=fixture/'hoodie';shutil.copytree(root/'hoodie',folder)
            self.assertEqual([x['id'] for x in office.starter_looks(fixture)],['hoodie'])
            manifest_path=folder/'manifest.json';manifest=json.loads(manifest_path.read_text());manifest['clips'].pop('lounge')
            manifest_path.write_text(json.dumps(manifest));self.assertEqual(office.starter_looks(fixture),[])

    def test_release_checksum_and_path_guard(self):
        import hashlib,zipfile
        with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
            p=Path(tmp); buf=io.BytesIO()
            with zipfile.ZipFile(buf,'w') as z:z.writestr('../outside.txt','benign fixture')
            data=buf.getvalue();(p/bootstrap.ZIP).write_bytes(data)
            (p/'SHA256SUMS').write_text('0'*64+'  '+bootstrap.ZIP+'\n')
            with self.assertRaisesRegex(ValueError,'checksum does not match'):bootstrap.prepare_release(p,p.as_uri())
            (p/'SHA256SUMS').write_text(hashlib.sha256(data).hexdigest()+'  '+bootstrap.ZIP+'\n')
            with self.assertRaisesRegex(ValueError,'unexpected path'):bootstrap.prepare_release(p,p.as_uri())
            self.assertFalse((p/'outside.txt').exists())

    def test_leak_gate_rejects_controls(self):
        loader=importlib.util.spec_from_file_location('gate',office.APP/'scripts'/'leak-check.py');m=importlib.util.module_from_spec(loader);loader.loader.exec_module(m)
        self.assertIn('private identifier',m.check('test.txt',m.PRIVATE[0].encode()))
        css_property=bytes.fromhex('7768697465')+b'-space:nowrap'
        self.assertEqual(m.check('test.css',b'.small{'+css_property+b'}'),[])
        self.assertIn('private identifier',m.check('test.css',b'/* '+m.PRIVATE[0].encode()+b' */'))
        self.assertIn('tail network IP',m.check('test.txt',b'100.'+b'110.12.14'))
        self.assertIn('email',m.check('test.txt',b'contact'+bytes([64])+b'example.org'))
        self.assertIn('key or credential',m.check('test.txt',b'ghp_'+b'A'*30))
        self.assertIn('private path',m.check('.'+'env',b'dummy'))
        self.assertIn('unexpected image',m.check('viewer/fixture.png',b'dummy'))

    def test_design_sheet_and_all_25_strips_register(self):
        import contextlib,json,time
        from argparse import Namespace
        with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp, patch.object(design,'DATA',Path(tmp)),patch.object(design,'profile_for',return_value='default'),contextlib.redirect_stdout(io.StringIO()) as output:
            started=time.monotonic(); folder=office.APP/'viewer'/'starters'/'hoodie'
            manifest=json.loads((folder/'manifest.json').read_text())['clips']
            design.new(Namespace(agent='default',photo=None,describe='Forest hoodie test',replace=False))
            sheet=Image.new('RGBA',(768,896));draw=ImageDraw.Draw(sheet)
            for x in (100,484):
                for y in (40,488):draw.rounded_rectangle((x,y,x+142,y+352),radius=48,fill='#58634e')
            draft=Path(tmp)/'sheet.png';sheet.save(draft)
            requested=json.loads(output.getvalue())
            self.assertEqual(requested['reference_image_urls'],[str(p) for p in design.STYLE_REFS])
            self.assertTrue(all(p.is_file() for p in design.STYLE_REFS))
            design.add('default/sheet',draft);design.review('default/sheet');design.approve('default/sheet',None,False)
            for idx,(clip,view) in enumerate(design.ORDER):
                design.next_job('default');job=f'default/{clip}-{view}'
                info=manifest[clip][view]
                design.add(job,folder/info['file']);design.review(job)
                seats=','.join(str(frame['seat_y']) for frame in info['frames']) if clip=='work' else None
                design.approve(job,seats,False)
                if idx==0:self.assertFalse((Path(tmp)/'looks.json').exists())
                if idx==1:self.assertIn('custom-',(Path(tmp)/'looks.json').read_text())
            design.next_job('default');root,spec=design.load('default')
            self.assertEqual(spec['calls'],26)
            self.assertIn('"strips": 25',output.getvalue())
            self.assertTrue(all(j['state']=='approved' for j in spec['jobs'].values()))
            registered=json.loads((Path(tmp)/'sprites'/spec['look']/'manifest.json').read_text())
            self.assertEqual(sum(len(v) for v in registered['clips'].values()),25)
            self.assertTrue(all(meta['frames'][0]['pose']=='SEATED' for meta in registered['clips']['work'].values()))
        print(f'Custom queue replay: 26 stored inputs, 25 registered strips, {time.monotonic()-started:.2f}s local processing; no generation calls.')

    def test_queue_failure_caps(self):
        import contextlib
        with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp, patch.object(design,'DATA',Path(tmp)),patch.object(design,'profile_for',return_value='default'),contextlib.redirect_stdout(io.StringIO()):
            from argparse import Namespace
            design.new(Namespace(agent='default',photo=None,describe='Toy robot',replace=False))
            root,spec=design.load('default');spec.pop('pending');spec['approved_sheet']=True;office.atomic_json(root/'queue.json',spec)
            design.next_job('default');design.fail('default/walk-front','quota','short pause')
            _,spec=design.load('default');self.assertTrue(spec['paused']);self.assertEqual(spec['jobs']['walk-front']['tries'],0)
            spec['paused']=False;office.atomic_json(root/'queue.json',spec)
            for n in range(2):
                design.next_job('default');design.fail('default/walk-front','moderation','declined')
            _,spec=design.load('default');self.assertEqual(spec['jobs']['walk-front']['state'],'fallback')
            for n in range(3):
                design.next_job('default');design.fail('default/work-front','quality','wrong bearing')
            _,spec=design.load('default');self.assertEqual(spec['jobs']['work-front']['tries'],3)
            spec['calls']=40;office.atomic_json(root/'queue.json',spec);design.next_job('default');_,spec=design.load('default');self.assertTrue(spec['reported']);self.assertNotIn('pending',spec)


if __name__=='__main__':unittest.main()
