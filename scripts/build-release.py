"""Build the reproducible, self-contained student release zip."""
import hashlib
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
STATIC=ROOT/'viewer'
DIST=ROOT/'dist-release'
APP=['office.py','state.py','design.py','bootstrap.py','VERSION','LICENSE','README.md','THIRD-PARTY-NOTICES','skill/hermes-office/SKILL.md']


def main():
    files={n:(ROOT/n).read_bytes() for n in APP}
    for path in STATIC.rglob('*'):
        if path.is_file():
            if path.is_symlink() or path.name.startswith('.'):
                raise SystemExit(f'Unexpected viewer path: {path.name}')
            files[path.relative_to(ROOT).as_posix()]=path.read_bytes()
    manifest=''.join(hashlib.sha256(data).hexdigest()+'  '+name+'\n' for name,data in sorted(files.items())).encode('ascii')
    (ROOT/'bundle.sha256').write_bytes(manifest)
    files['bundle.sha256']=manifest
    subprocess.run([sys.executable,str(ROOT/'scripts'/'leak-check.py')],check=True)
    DIST.mkdir(exist_ok=True)
    archive=DIST/'hermes-office.zip'
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,data in sorted(files.items()):
            meta=zipfile.ZipInfo(name,date_time=(2020,1,1,0,0,0));meta.external_attr=0o100644<<16
            z.writestr(meta,data,zipfile.ZIP_DEFLATED,9)
    subprocess.run([sys.executable,str(ROOT/'scripts'/'leak-check.py'),'--zip',str(archive)],check=True)
    checksum=hashlib.sha256(archive.read_bytes()).hexdigest()+'  '+archive.name+'\n'
    (DIST/'SHA256SUMS').write_text(checksum,encoding='ascii')
    print(checksum,end='')


if __name__=='__main__':main()
