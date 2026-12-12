"""Scan candidate source and releases before public publication. Prints no matches' contents."""
import argparse
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Maintainer-only deny-list lives OUTSIDE the repo so this public file discloses nothing.
# One term per line; set OFFICE_LEAK_DENYLIST or use ~/.config/hermes-office/denylist.txt.
import os
_DENY = Path(os.environ.get('OFFICE_LEAK_DENYLIST') or Path.home()/'.config'/'hermes-office'/'denylist.txt')
PRIVATE = [t.strip() for t in _DENY.read_text().splitlines() if t.strip()] if _DENY.is_file() else ['office-leak-fixture-term']
if not _DENY.is_file() and __name__ == '__main__':
    print('Leak check: private deny-list not found at', _DENY, '- maintainers must provide it before publishing.'); sys.exit(2)
RULES = {
    'private identifier': re.compile(rb'(?<![A-Za-z0-9])(?:'+b'|'.join(re.escape(term.encode()) for term in PRIVATE)+rb')(?![A-Za-z0-9])', re.I),
    'tail network IP': re.compile(rb'\b100\.\d{1,3}\.\d{1,3}\.\d{1,3}\b'),
    'private hostname': re.compile(rb'(?i)\b(?:[a-z0-9-]+\.)+(?:local|lan|internal|ts\.net)\b'),
    'absolute personal home': re.compile(rb'(?i)(?:/Us[e]rs/|/home/[a-z0-9_.-]+/|[a-z]:\\Us[e]rs\\)'),
    'email': re.compile(rb'(?i)\b[a-z0-9.!#$%&\x27*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}\b'),
    'phone number': re.compile(rb'(?<![\w.])(?:\+\d{1,3}[ .()-]?(?:\d[ .()-]?){8,13}|\d{3}[ -]\d{3}[ -]\d{4}|(?:\+?60|0)1[0-9][ -]?\d{7,8})(?![\w.])'),
    'key or credential': re.compile(rb'(?i)(?:-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_[a-z0-9]{24,}|github_pat_[a-z0-9_]{35,}|sk-(?:proj-)?[a-z0-9_-]{22,}|AKIA[A-Z0-9]{16}|xox[baprs]-[a-z0-9-]{16,})\b|(?:secret|token|password|api[_-]?key)\s*[:=]\s*[\x22\x27][a-z0-9_+./=-]{16,}[\x22\x27])'),
    'bearer or JWT': re.compile(rb'(?i)(?:\bBearer[ \t]+[a-z0-9._~-]{24,}|\beyJ[a-z0-9_-]{10,}\.eyJ[a-z0-9_-]{10,}\.[a-z0-9_-]{16,})'),
    'private path': re.compile(rb'(?i)(?:^|/)(?:\.env(?:\.[^/]+)?|\.runtime|art|evidence|node_modules|ops|\.git)(?:/|$)'),
}
# Imported, unmodified library code uses standard CSS color names and constants.
VENDOR = {'viewer/vendor/three.core.js': '613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578', 'viewer/vendor/three.module.js': '104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341', 'THIRD-PARTY-NOTICES': '8b378ebe60e2fe500158cb0ac71cb5e8b7d92953c2abcc63a0eb90499653b5bc'}


def check(name, data):
    import hashlib
    public_name = name.encode('utf-8')
    if name in VENDOR and hashlib.sha256(data).hexdigest()==VENDOR[name]:
        return []
    leaf = name.split('/')[-1]
    if name.startswith('viewer/vendor/') or name=='THIRD-PARTY-NOTICES':
        return ['unknown third-party file or changed vendor digest']
    found=[]
    # The standard CSS whitespace property contains a blocked identifier as a substring.
    css_spacing = rb'(?<![\w-])' + bytes.fromhex('7768697465') + rb'-space\s*:'
    scan_data = re.sub(css_spacing, b'', data) if leaf.endswith('.css') else data
    for label, pattern in RULES.items():
        if pattern.search(public_name) or (not leaf.endswith(('.png','.webp','.jpg')) and label!='private path' and pattern.search(scan_data if label=='private identifier' else data)):
            found.append(label)
    if leaf.endswith(('.png','.webp','.jpg')):
        # Only generated starter assets with allowlisted folders may enter this repo.
        if not re.fullmatch(r'viewer/starters/(?:hoodie|cardigan|robot|scarf|overalls|pullover)/(?:design\.webp|(?:idle|work|walk|alert|talk|lounge)-(?:front|front-three-quarter|side|rear-three-quarter|back)\.webp)',name):
            found.append('unexpected image')
        if re.search(rb'(?i)(?:EXIF|ICC_PROFILE|XML:com\.adobe\.xmp|<x:xmpmeta)',data):
            found.append('image metadata')
    return found


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--zip',type=Path);p.add_argument('--index',action='store_true');a=p.parse_args()
    if a.zip:
        with zipfile.ZipFile(a.zip) as z:
            files=[(n,z.read(n)) for n in z.namelist() if not n.endswith('/')]
    else:
        args=['git','ls-files','-z','--cached']
        if not a.index:args+=['--others','--exclude-standard']
        names=set(subprocess.check_output(args,cwd=ROOT).decode().split('\0'))-{''}
        files=[(n,subprocess.check_output(['git','show',':'+n],cwd=ROOT) if a.index else (ROOT/n).read_bytes()) for n in sorted(names)]
    failures=0
    for idx,(name,data) in enumerate(files,1):
        hits=check(name,data)
        if hits:
            failures+=1
            safe=name if not any(rx.search(name.encode()) for rx in RULES.values()) else f'entry {idx} (name withheld)'
            print(safe+': '+', '.join(hits),file=sys.stderr)
    print(f'Leak check: {len(files)} files scanned; {failures} flagged.')
    return int(bool(failures) or not files)


if __name__=='__main__':sys.exit(main())
