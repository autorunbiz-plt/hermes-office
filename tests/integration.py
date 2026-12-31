"""Exercise an extracted zip with disposable homes. Never points at real APIs."""
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import zipfile
import urllib.error
import urllib.request
from pathlib import Path
from fixtures import profile, schema_text

ROOT=Path(__file__).resolve().parents[1]
TMP=Path(os.environ['OFFICE_TEST_TMP']).resolve()
OUTPUT=Path(os.environ['OFFICE_BROWSER_OUTPUT']).resolve()


def run_py(path,*args,expected=0,label=None,env):
    proc=subprocess.run([sys.executable,'-B',str(path),*map(str,args)],env=env,capture_output=True,text=True,timeout=45)
    print(f'{label or " ".join(map(str,args))}: exit {proc.returncode}',flush=True)
    if proc.returncode!=expected:raise AssertionError(proc.stdout+'\n'+proc.stderr)
    return proc.stdout


def get(url,headers=None,expect=200):
    request=urllib.request.Request(url,headers=headers or {})
    try:
        with urllib.request.urlopen(request,timeout=4) as r:
            assert r.status==expect
            return r.read()
    except urllib.error.HTTPError as exc:
        assert exc.code==expect, (exc.code,expect)


def stage_update(dest):
    dest.mkdir()
    source=ROOT/'dist-release'/'hermes-office.zip'; target=dest/source.name
    with zipfile.ZipFile(source) as incoming, zipfile.ZipFile(target,'w',zipfile.ZIP_DEFLATED) as outgoing:
        version=b'0.2.1-beta-test\n'
        for item in incoming.infolist():
            data=incoming.read(item.filename)
            if item.filename=='VERSION':data=version
            if item.filename=='bundle.sha256':
                lines=data.decode().splitlines()
                data=('\n'.join(hashlib.sha256(version).hexdigest()+'  VERSION' if line.endswith('  VERSION') else line for line in lines)+'\n').encode()
            outgoing.writestr(item,data)
    (dest/'SHA256SUMS').write_text(hashlib.sha256(target.read_bytes()).hexdigest()+'  '+target.name+'\n')
    return dest.as_uri()


def main():
    OUTPUT.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(prefix='install with spaces ',dir=TMP) as tmp:
        d=Path(tmp);home=d/'hermes';schema=schema_text();profile(home,schema,'working',os.getpid(),'Studio')
        env=dict(os.environ,HERMES_HOME=str(home));app=home/'apps'/'hermes-office';office=app/'office.py';verified=(ROOT/'dist-release').as_uri()
        bootstrap=d/'hermes-office-install.py';shutil.copyfile(ROOT/'bootstrap.py',bootstrap)
        def cli(*args,**kwargs):return run_py(office,*args,env=env,**kwargs)
        def design(*args,**kwargs):return run_py(app/'design.py',*args,env=env,**kwargs)
        def start():return cli('start','--no-browser').strip()
        def read(url):return json.loads(get(url+'/api/state'))['agents']
        def phase(url,*values):assert [a['status'] for a in read(url)]==list(values),read(url)
        out=run_py(bootstrap,'--release-base',verified,'--no-browser',label='Fresh install from verified local zip',env=env)
        local=re.search(r'http://127\.0\.0\.1:\d+',out)[0];assert (home/'skills/hermes-office/SKILL.md').is_file()
        custom_skill=home/'skills'/'custom-note'/'SKILL.md';custom_skill.parent.mkdir(parents=True);custom_skill.write_text('student-owned skill')
        try:
            again=run_py(bootstrap,'--release-base',verified,'--no-browser',label='Second install preserves existing app data',env=env)
            local=re.search(r'http://127[.]0[.]0[.]1:[0-9]+',again)[0]
            assert custom_skill.read_text()=='student-owned skill'
            assert 'Office is open:' in cli('status');assert 'Viewer and app files verified' in cli('doctor');phase(local,'working');print('One agent/readback: exit 0')
            studio=read(local)[0];assert studio['name']=='Studio' and studio['model']=='demo-model' and studio['last_active'];assert set(studio)=={'id','name','status','model','last_active','look'}
            get(local+'/api/state',{'Host':'wrong.example.org'},403);get(local+'/api/state',{'Origin':'https://wrong.example.org'},403)
            for suffix in ('/../office.py','/local/running.json','/_control','/state.db','/gateway_state.json'):get(local+suffix,expect=404)
            print('Loopback host/origin/static boundary: exit 0')
            browserhome=home/'profiles'/'Builder'
            profile(browserhome,schema,'idle',os.getpid());phase(local,'working','idle');print('Two agents working/idle: exit 0')
            before=(browserhome/'gateway_state.json').read_text();j=json.loads(before);j['pid']=2147483600;(browserhome/'gateway_state.json').write_text(json.dumps(j));phase(local,'working','offline');print('Two agents with one offline: exit 0')
            j['pid']=os.getpid();j['updated_at']-=600;(browserhome/'gateway_state.json').write_text(json.dumps(j));phase(local,'working','unknown');print('Stale status: exit 0')
            (browserhome/'gateway_state.json').write_text(before)
            catalog=get(local+'/starters/catalog.json');preview=get(local+'/starters/cardigan/design.webp')
            assert catalog is not None and [a['id'] for a in json.loads(catalog)['looks']]==['hoodie','cardigan','scarf','overalls','pullover','robot']
            assert preview is not None and preview.startswith(b'RIFF')
            for ident in ('cardigan','scarf','overalls','pullover','robot','hoodie'):
                design('choose','default',ident);assert read(local)[0]['look']==ident
            custom=app/'local'/'sprites'/'custom-fixture';custom.mkdir(parents=True);(custom/'manifest.json').write_text('{"clips":{}}')
            replacement=stage_update(d/'next-release')
            update=cli('update','--release-base',replacement,label='Update from file release while open')
            local=re.search(r'http://127\.0\.0\.1:\d+',update)[0];assert read(local)[0]['look']=='hoodie';assert (home/'skills/hermes-office/SKILL.md').is_file()
            assert (app/'VERSION').read_text().strip()=='0.2.1-beta-test' and (custom/'manifest.json').read_text()=='{"clips":{}}'
            if os.environ.get('OFFICE_BROWSER'):
                browser_env={k:v for k,v in os.environ.items() if k not in ('PYTHONPATH','PYTHONHOME','VIRTUAL_ENV')}
                result=subprocess.run(['/usr/bin/python3','-B',str(ROOT/'tests'/'browser_check.py'),local,str(browserhome/'gateway_state.json'),str(OUTPUT)],env=browser_env,timeout=220)
                print(f'Chrome desktop and iPhone 13 emulation: exit {result.returncode}',flush=True);result.check_returncode()
            assert cli('feedback','--no-browser').strip().endswith('#feedback')
            cli('stop');assert cli('status').strip()=='Office is closed.'
            try:get(local);raise AssertionError('listener still open')
            except urllib.error.URLError:pass
            with socket.socket() as busy:
                busy.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
                busy.bind(('127.0.0.1',5299));busy.listen();fallback=start();assert not fallback.endswith(':5299');phase(fallback,'working','idle');cli('stop')
            print('Preferred port busy / fallback listening / no listener after stop: exit 0')
            cli('doctor','--fix')
            cli('uninstall');assert not app.exists() and not (home/'skills/hermes-office').exists()
            assert custom_skill.read_text()=='student-owned skill'
            assert (home/'state.db').is_file() and (browserhome/'state.db').is_file()
            try:get(local);raise AssertionError('uninstall left a listener open')
            except urllib.error.URLError:pass
            print('Uninstall readback, Hermes data retained: exit 0')
        finally:
            if office.exists():cli('stop')
    missing=Path(tempfile.mkdtemp(prefix='missing-',dir=TMP));env=dict(os.environ,HERMES_HOME=str(missing))
    try:run_py(ROOT/'office.py','doctor',label='Missing profile detection (expected nonzero)',env=env,expected=1)
    finally:missing.rmdir()


if __name__=='__main__':main()
