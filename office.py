"""Hermes Office: on-demand loopback viewer and installer maintenance."""
import argparse
import hashlib
import hmac
import json
import mimetypes
import os
import platform
import re
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import cast

from state import homes, live_pid, read_record, roster, sample

APP = Path(__file__).resolve().parent
STATIC = APP / 'viewer'
DATA = APP / 'local'
RUN = DATA / 'running.json'
LOOP = '127.0.0.1'
PORT = 5299
HOME_URL = 'https://autorunbiz.com/hermes-office'
RELEASE = 'https://github.com/autorunbiz-plt/hermes-office/releases/latest/download/'
ASSET = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9_.-]*(?:/[a-zA-Z0-9][a-zA-Z0-9_.-]*)*\Z')
STARTER_VIEWS = frozenset(('front', 'front-three-quarter', 'side', 'rear-three-quarter', 'back'))
STARTER_CLIPS = {'idle': 1, 'work': 2, 'walk': 4, 'alert': 1, 'talk': 1, 'lounge': 1}
OWNED_SKILL = '<!-- hermes-office-release-skill -->'
CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"


def complete_starter_bearings(folder, bearings, count, clip):
    if not isinstance(bearings, dict) or bearings.keys() != STARTER_VIEWS:
        return False
    for view, strip in bearings.items():
        filename = f'{clip}-{view}.webp'
        if not isinstance(strip, dict) or strip.get('file') != filename or not (folder/filename).is_file():
            return False
        frames = strip.get('frames')
        if not isinstance(frames, list) or len(frames) != count:
            return False
        for frame in frames:
            if not isinstance(frame, dict):
                return False
            top, bottom, seat = (frame.get(key) for key in ('top', 'bottom', 'seat_y'))
            if type(top) is not int or type(bottom) is not int or not 0 <= top < bottom <= 448:
                return False
            if clip in ('work', 'lounge'):
                if frame.get('pose') != 'SEATED' or type(seat) is not int or not top < seat < bottom:
                    return False
            elif frame.get('pose') != 'STANDING' or seat is not None:
                return False
    return True


def starter_looks(root):
    """Expose only approved starters with every authored bearing and frame strip."""
    choices = read_record(root/'catalog.json').get('looks')
    if not isinstance(choices, list):
        return []
    ready = []
    for item in choices:
        if not isinstance(item, dict) or item.get('available') is not True:
            continue
        ident = item.get('id')
        if not isinstance(ident, str) or not re.fullmatch(r'[a-z0-9-]{1,64}', ident):
            continue
        folder = root/ident
        clips = read_record(folder/'manifest.json').get('clips')
        if not isinstance(clips, dict) or clips.keys() != STARTER_CLIPS.keys():
            continue
        if all(complete_starter_bearings(folder, clips[clip], count, clip) for clip, count in STARTER_CLIPS.items()):
            ready.append(item)
    return ready


def atomic_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temp = path.with_name('.tmp-'+secrets.token_hex(8))
    try:
        with os.fdopen(os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w', encoding='utf-8') as f:
            json.dump(obj, f, ensure_ascii=False)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def integrity(root):
    manifest = root/'bundle.sha256'
    expected = {'viewer/index.html', 'viewer/office.js', 'viewer/office.css', 'office.py', 'state.py', 'design.py', 'VERSION', 'skill/hermes-office/SKILL.md'}
    try:
        files = {}
        for entry in manifest.read_text(encoding='utf-8').splitlines():
            digest, path = entry.split('  ', 1)
            if not re.fullmatch(r'[a-f0-9]{64}', digest) or not ASSET.fullmatch(path) or path in files:
                return False
            f = root/path
            if any(part.is_symlink() for part in (f, *[p for p in f.parents if p != root and root in p.parents])):
                return False
            files[path] = hashlib.sha256(f.read_bytes()).hexdigest() == digest
        scene_files = {p.relative_to(root).as_posix() for p in (root/'viewer').rglob('*') if p.is_file()}
        return expected <= files.keys() and scene_files <= files.keys() and all(files.values())
    except (OSError, ValueError):
        return False


def available_port():
    with socket.socket() as sock:
        try:
            sock.bind((LOOP, PORT))
        except OSError:
            sock.bind((LOOP, 0))
        return sock.getsockname()[1]


def endpoint(port):
    return f'http://{LOOP}:{port}'


def wsl():
    return platform.system() == 'Linux' and ('microsoft' in platform.release().lower() or bool(os.environ.get('WSL_INTEROP')))


def open_browser(url):
    if wsl():
        for name in ('wslview', 'explorer.exe'):
            if path := shutil.which(name):
                try:
                    result = subprocess.run([path, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=8)
                    if result.returncode == 0 or (name == 'explorer.exe' and result.returncode == 1):
                        return
                except (OSError, subprocess.SubprocessError):
                    continue
    try:
        webbrowser.open(url)
    except (OSError, webbrowser.Error):
        pass  # URL is printed independently.


def probe(record, stop=False):
    """Require the capability from our pid file; never kill an unverified PID."""
    port, pid, key = (record.get(k) for k in ('port', 'pid', 'control'))
    if not (type(port) is int and 1024 <= port <= 65535 and type(pid) is int and isinstance(key, str) and re.fullmatch('[a-f0-9]{64}', key)):
        return False
    # No proxy, including on hosts with global HTTP proxy settings.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    request = urllib.request.Request(endpoint(port) + '/_control', data=b'' if stop else None,
                                     headers={'X-Office-Control': key})
    try:
        with opener.open(request, timeout=.7) as response:
            return json.load(response).get('pid') == pid
    except (OSError, ValueError):
        return False


def stop_office():
    record = read_record(RUN)
    if not RUN.exists():
        return True
    if probe(record, stop=True):
        for _ in range(50):
            if not RUN.exists() and not probe(record):
                return True
            time.sleep(.1)
    if live_pid(record.get('pid')) is False or not record:
        RUN.unlink(missing_ok=True)
        return True
    print('Office could not verify that its process stopped. No unrelated process was closed.', file=sys.stderr)
    return False


def start_office(browser=True):
    record = read_record(RUN)
    if not probe(record):
        if RUN.exists() and live_pid(record.get('pid')) is not False and record:
            raise ValueError('An Office process is marked running but did not reply. Run doctor before reopening.')
        if not integrity(APP):
            raise ValueError('Viewer files are missing or damaged. Run update to repair them.')
        DATA.mkdir(exist_ok=True, mode=0o700)
        flags = {'creationflags': subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == 'nt' else {'start_new_session': True}
        with (DATA/'server.log').open('ab') as log:
            child = subprocess.Popen([sys.executable, '-B', str(APP/'office.py'), '_serve'], cwd=APP.parent,
                                     stdin=subprocess.DEVNULL, stdout=log, stderr=log, **flags)
        for _ in range(50):
            record = read_record(RUN)
            if probe(record):
                break
            if child.poll() is not None:
                raise ValueError('Office did not start. Run doctor for help.')
            time.sleep(.1)
        else:
            raise ValueError('Office did not answer. Run doctor for help.')
    url = endpoint(record['port'])
    print(url, flush=True)
    if browser:
        open_browser(url)


class OfficeServer(ThreadingHTTPServer):
    allow_reuse_port = False
    root: Path
    control: str
    looks: list
    look_ids: frozenset


class Handler(BaseHTTPRequestHandler):
    @property
    def office(self):
        return cast(OfficeServer,self.server)

    server_version = 'HermesOffice'
    sys_version = ''

    def log_message(self, format, *args):
        pass

    def allowed(self):
        own = endpoint(self.office.server_port)
        return (self.headers.get_all('Host') == [own.split('//', 1)[1]] and
                self.headers.get('Origin') in (None, own) and
                self.headers.get('Sec-Fetch-Site') not in ('cross-site', 'same-site'))

    def send(self, body=b'', kind='text/plain; charset=utf-8', status=200):
        self.send_response(status)
        for k, v in {'Content-Type': kind, 'Content-Length': str(len(body)), 'Cache-Control': 'no-store',
                     'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff',
                     'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
                     'Referrer-Policy': 'no-referrer'}.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def as_json(self, obj):
        self.send(json.dumps(obj, ensure_ascii=True).encode('ascii'), 'application/json')

    def control(self):
        candidate = self.headers.get('X-Office-Control', '').encode('utf-8')
        if not self.allowed() or not hmac.compare_digest(candidate, self.office.control.encode('ascii')):
            self.send(status=404)
            return
        self.as_json({'pid': os.getpid()})
        if self.command == 'POST':
            threading.Thread(target=self.office.shutdown, daemon=True).start()

    def do_POST(self):
        if self.path == '/_control':
            self.control()
        else:
            self.send(status=404)

    def do_GET(self):
        if not self.allowed():
            self.send(status=403)
            return
        if self.path == '/_control':
            self.control()
            return
        if self.path == '/api/state':
            now = time.time()
            discovered = roster(self.office.root)
            selected = discovered[:4]
            choices = read_record(DATA/'looks.json')
            rows = []
            shared = read_record(self.office.root/'gateway_state.json')
            for ident, path in selected:
                row = sample(ident, path, now, shared)
                look = choices.get(ident)
                row['look'] = None
                if isinstance(look, str) and (look in self.office.look_ids or re.fullmatch(r'custom-[a-f0-9]{20}', look)):
                    row['look'] = look
                # A custom design that gains angles is refreshed without a reload.
                if row['look'] and row['look'].startswith('custom-'):
                    manifest = DATA/'sprites'/row['look']/'manifest.json'
                    try:
                        row['look_revision'] = str(manifest.stat().st_mtime_ns)
                    except OSError:
                        row['look_revision'] = None
                rows.append(row)
            self.as_json({'agents': rows, 'extra': len(discovered)-len(selected)})
            return
        urlpath = urllib.parse.urlsplit(self.path).path
        if urlpath == '/starters/catalog.json':
            self.as_json({'looks': self.office.looks})
            return
        rel = urlpath.lstrip('/') or 'index.html'
        if not ASSET.fullmatch(rel) or '..' in rel.split('/'):
            self.send(status=404)
            return
        base = STATIC
        if rel.startswith('custom/'):
            base = DATA/'sprites'
            rel = rel[7:]
            if not re.fullmatch(r'custom-[a-f0-9]{20}/(?:manifest\.json|[a-z-]+-[a-f0-9]{16}\.webp)', rel):
                self.send(status=404)
                return
        path = base/rel
        if base.resolve() not in path.resolve().parents or path.suffix not in {'.html','.css','.js','.json','.webp','.png','.svg'}:
            self.send(status=404)
            return
        try:
            payload = path.read_bytes()
        except OSError:
            self.send(status=404)
            return
        mime = 'text/javascript' if path.suffix == '.js' else mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        self.send(payload, mime)

    do_HEAD = do_GET


def serve():
    if not integrity(APP):
        raise ValueError('Install is damaged. Run update.')
    try:
        server = OfficeServer((LOOP, PORT), Handler)
    except OSError:
        server = OfficeServer((LOOP, 0), Handler)
    with server:
        server.root = homes()[0]
        server.control = secrets.token_hex(32)
        server.looks = starter_looks(STATIC/'starters')
        server.look_ids = frozenset(item['id'] for item in server.looks)
        DATA.mkdir(exist_ok=True, mode=0o700)
        # O_EXCL closes two simultaneous starts. A stale file is only replaced after probing its owner.
        if RUN.exists():
            previous = read_record(RUN)
            if probe(previous) or live_pid(previous.get('pid')) is not False:
                raise ValueError('Another Office instance already owns the pid file.')
            RUN.unlink(missing_ok=True)
        fd = os.open(RUN, os.O_WRONLY | os.O_EXCL | os.O_CREAT, 0o600)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as f:
                json.dump(dict(pid=os.getpid(), port=server.server_port, control=server.control), f)
            server.serve_forever(poll_interval=.1)
        finally:
            RUN.unlink(missing_ok=True)


def install_skill(active, missing_only=False):
    target = active/'skills'/'hermes-office'/'SKILL.md'
    if target.is_symlink() or target.parent.is_symlink():
        raise ValueError('Office skill path is a link; leave it untouched.')
    if target.exists():
        if OWNED_SKILL not in target.read_text(encoding='utf-8'):
            raise ValueError('An unrelated skill has this name; rename it before installing Office.')
        if missing_only:
            return target
    source = APP/'skill'/'hermes-office'/'SKILL.md'
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
    return target


def doctor(fix=False):
    from state import home_path
    root, active = homes()
    found = roster(root)
    record = read_record(RUN)
    port = record['port'] if probe(record) else available_port()
    try:
        from PIL import Image, features
        pillow = bool(Image and features.check('webp'))
    except ImportError:
        pillow = False
    checks = [(sys.version_info >= (3, 10), 'Python 3.10 or later', 'Use the Python interpreter shipped with Hermes.'),
              (pillow, 'Pillow with WebP support', 'Use the Python interpreter shipped with Hermes; repair Hermes if it has no Pillow.'),
              (root.is_dir(), 'Hermes home found', 'Set HERMES_HOME to the folder containing your Hermes data.'),
              (bool(found), '%d local profile(s) found' % len(found), 'Finish Hermes setup on this computer. No agents were found.'),
              (True, f'Local port {port} is usable' + (' (the preferred port is busy)' if port != PORT else ''), ''),
              (integrity(APP), 'Viewer and app files verified', 'Run update or reinstall from a verified release zip.')]
    if fix and all(check[0] for check in checks):
        if RUN.exists() and live_pid(record.get('pid')) is False:
            RUN.unlink(missing_ok=True)
            print('Fixed: cleared a stale Office pid file.')
        install_skill(active, missing_only=True)
    for ok, label, how in checks:
        print(('OK: '+label) if ok else ('FIX: '+how))
    if RUN.exists() and not probe(record) and live_pid(record.get('pid')) is not False and record:
        print('FIX: Office pid record could not be verified; the process was not touched. If the previous Office crashed, restart this computer and run doctor --fix.')
        return 1
    return 0 if all(v[0] for v in checks) else 1


def installed_path():
    root = homes()[0]
    target = root/'apps'/'hermes-office'
    if target.is_symlink() or target.parent.is_symlink() or APP != target:
        raise ValueError('Run this command from the installed Hermes Office app, not a source checkout.')
    return target


def update(release_base):
    from bootstrap import prepare_release
    target = installed_path()
    was_running = probe(read_record(RUN))
    staged = prepare_release(target.parent, release_base)
    backup = target.with_name('.office-backup-'+secrets.token_hex(6))
    try:
        if not integrity(staged):
            raise ValueError('Downloaded bundle did not pass integrity checks; your office was left unchanged.')
        if not stop_office():
            raise ValueError('Close Office before updating.')
        os.chdir(target.parent)
        target.rename(backup)
        try:
            if (backup/'local').exists():
                (backup/'local').rename(staged/'local')
            staged.rename(target)
        except OSError:
            if (staged/'local').exists():
                (staged/'local').rename(backup/'local')
            backup.rename(target)
            raise
        active = homes()[1]
        for home in {active, homes()[0], *(path for _, path in roster(homes()[0]))}:
            path = home/'skills'/'hermes-office'/'SKILL.md'
            if path.is_file() and not path.is_symlink() and not path.parent.is_symlink() and OWNED_SKILL in path.read_text(encoding='utf-8'):
                shutil.copyfile(target/'skill'/'hermes-office'/'SKILL.md', path)
        print('Office updated. Your characters are unchanged.')
        if was_running:
            subprocess.run([sys.executable, '-B', str(target/'office.py'), 'start', '--no-browser'], check=True)
    finally:
        if target.exists() and backup.exists():
            shutil.rmtree(backup)
        if staged.exists():
            shutil.rmtree(staged)


def uninstall():
    target = installed_path()
    if not stop_office():
        return 1
    root, active = homes()
    for home in {root, active, *(path for _, path in roster(root))}:
        p = home/'skills'/'hermes-office'/'SKILL.md'
        if p.is_file() and not p.is_symlink() and not p.parent.is_symlink() and OWNED_SKILL in p.read_text(encoding='utf-8'):
            p.unlink()
            if not any(p.parent.iterdir()):
                p.parent.rmdir()
    os.chdir(target.parent)
    shutil.rmtree(target)
    print('Hermes Office and its local characters were removed. Hermes was not changed.')
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest='command', required=True)
    for cmd in ('start','stop','status','doctor','update','uninstall','feedback','install-skill','_serve'):
        sub = actions.add_parser(cmd)
        if cmd in ('start','feedback'):
            sub.add_argument('--no-browser', action='store_true')
        if cmd == 'doctor':
            sub.add_argument('--fix', action='store_true')
        if cmd == 'update':
            sub.add_argument('--release-base', default=RELEASE, help='Use the official release unless testing offline.')
    args = parser.parse_args()
    try:
        match args.command:
            case 'start': start_office(not args.no_browser)
            case 'stop':
                if not stop_office(): return 1
                print('Office closed.')
            case 'status':
                record = read_record(RUN)
                print('Office is open: '+endpoint(record['port']) if probe(record) else 'Office is closed.')
            case 'doctor': return doctor(args.fix)
            case '_serve': serve()
            case 'install-skill': print(install_skill(homes()[1]))
            case 'update': update(args.release_base)
            case 'uninstall': return uninstall()
            case 'feedback':
                print(HOME_URL+'#feedback', flush=True)
                if not args.no_browser: open_browser(HOME_URL+'#feedback')
        return 0
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        print('Office: '+str(exc), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
