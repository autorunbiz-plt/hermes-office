"""Install the verified release using the Python supplied by Hermes."""
import argparse
import hashlib
import os
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

# Download and inspect this bootstrap using the agent install guide:
# https://raw.githubusercontent.com/autorunbiz-plt/hermes-office/main/INSTALL-FOR-AGENTS.md
RELEASE = 'https://github.com/autorunbiz-plt/hermes-office/releases/latest/download/'
ZIP = 'hermes-office.zip'
MAX = 96 * 1024 * 1024


def root_path():
    configured = os.environ.get('HERMES_HOME')
    if configured:
        active = Path(os.path.expandvars(configured)).expanduser().resolve()
    elif os.name == 'nt':
        active = Path(os.environ.get('LOCALAPPDATA') or Path.home()/'AppData'/'Local')/'hermes'
    else:
        active = Path.home()/'.hermes'
    return active.parent.parent if active.parent.name == 'profiles' else active


def download(base, name, limit):
    url = base.rstrip('/')+'/'+name
    parsed = urllib.parse.urlsplit(url)
    if not (parsed.scheme == 'https' and parsed.hostname == 'github.com' and base.rstrip('/') == RELEASE.rstrip('/') or
            parsed.scheme == 'file' and parsed.netloc in ('', 'localhost') or
            parsed.scheme == 'http' and parsed.hostname in ('127.0.0.1', 'localhost')):
        raise ValueError('Use the official GitHub release address (or an explicit local test release).')
    request = urllib.request.Request(url, headers={'User-Agent':'HermesOffice/1'})
    with urllib.request.urlopen(request, timeout=60) as stream:
        end = urllib.parse.urlsplit(stream.geturl())
        if parsed.scheme == 'https' and not (end.scheme == 'https' and (end.hostname == 'github.com' or (end.hostname or '').endswith('.githubusercontent.com'))):
            raise ValueError('Unexpected release download redirect.')
        data = stream.read(limit+1)
    if len(data) > limit:
        raise ValueError('Downloaded release file is too large.')
    return data


def prepare_release(parent, base):
    if parent.is_symlink():
        raise ValueError('The app folder is a link; Office will not install there.')
    parent.mkdir(parents=True, exist_ok=True)
    sums = download(base, 'SHA256SUMS', 16384).decode('ascii')
    entries = re.findall(r'(?m)^([a-f0-9]{64}) [ *]hermes-office\.zip\r?$', sums)
    if len(entries) != 1:
        raise ValueError('No single checksum for the release zip was found.')
    data = download(base, ZIP, MAX)
    if hashlib.sha256(data).hexdigest() != entries[0]:
        raise ValueError('Release checksum does not match; nothing was installed.')
    staged = Path(tempfile.mkdtemp(prefix='.office-stage-', dir=parent))
    try:
        import io
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            total, names = 0, set()
            allowed = {'office.py','design.py','state.py','bootstrap.py','VERSION','LICENSE','README.md','THIRD-PARTY-NOTICES','bundle.sha256'}
            for file in z.infolist():
                n = file.filename
                if (not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]*(/[a-zA-Z0-9][a-zA-Z0-9_.-]*)*',n) or
                    not (n in allowed or n.startswith('viewer/') or n == 'skill/hermes-office/SKILL.md') or
                    n.casefold() in names or any(part.endswith('.') or part.split('.')[0].upper() in
                       {'CON','PRN','AUX','NUL',*(f'COM{i}' for i in range(1,10)),*(f'LPT{i}' for i in range(1,10))} for part in n.split('/')) or
                    stat.S_ISLNK(file.external_attr >> 16)):
                    raise ValueError('Release contains an unexpected path.')
                names.add(n.casefold())
                total += file.file_size
                if total > MAX*4 or len(names) > 2048:
                    raise ValueError('Unpacked release exceeds its size limit.')
                out = staged/n
                out.parent.mkdir(exist_ok=True, parents=True)
                with z.open(file) as src, out.open('xb') as dst:
                    shutil.copyfileobj(src, dst)
        if not {'office.py','bundle.sha256','version','viewer/index.html','skill/hermes-office/skill.md'} <= names:
            raise ValueError('Release is missing required files.')
        return staged
    except BaseException:
        shutil.rmtree(staged)
        raise


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--release-base', default=RELEASE, help='Only for a local test release.')
    p.add_argument('--no-browser', action='store_true', help='Return the URL without opening a browser.')
    args = p.parse_args()
    try:
        if sys.version_info < (3,10):
            raise ValueError('Use Python 3.10 or newer from your Hermes installation.')
        from PIL import features
        if not features.check('webp'):
            raise ValueError('Use the Hermes Python with Pillow/WebP support.')
        root = root_path()
        if not root.is_dir():
            raise ValueError('No Hermes data home found. Finish setting up Hermes before installing Office.')
        target = root/'apps'/'hermes-office'
        if target.is_symlink() or target.parent.is_symlink():
            raise ValueError('Office cannot use a linked install folder.')
        if not target.exists():
            staged = prepare_release(target.parent, args.release_base)
            try:
                staged.rename(target)
            finally:
                if staged.exists():
                    shutil.rmtree(staged)
        else:
            print('Office is already installed. Keeping your characters and settings.', flush=True)
        cmd = [sys.executable, '-B', str(target/'office.py')]
        # Hermes launchers may add their managed site-packages to sys.path
        # without exposing them to child interpreters. Preserve that runtime
        # import context for the Office CLI subprocesses.
        child_env = os.environ.copy()
        runtime_paths = [p for p in sys.path if p and os.path.isdir(p)]
        if runtime_paths:
            inherited = child_env.get('PYTHONPATH')
            child_env['PYTHONPATH'] = os.pathsep.join(runtime_paths + ([inherited] if inherited else []))
        subprocess.run(cmd+['doctor'], check=True, env=child_env)
        subprocess.run(cmd+['install-skill'], check=True, env=child_env)
        subprocess.run(cmd+['start']+(['--no-browser'] if args.no_browser else []), check=True, env=child_env)
        return 0
    except (OSError, ValueError, ImportError, subprocess.SubprocessError, zipfile.BadZipFile) as e:
        print('Install did not finish: '+str(e), file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
