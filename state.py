"""Local status projection. Do not read conversation fields or send raw records."""
import ctypes
import datetime as dt
import json
import os
import re
import sqlite3
import stat
import time
from contextlib import closing
from pathlib import Path, PureWindowsPath

PROFILE = re.compile(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}\Z')
MODEL = re.compile(r'[\w][\w./:+-]{0,95}\Z', re.ASCII)
IDENTITY = ('config.yaml', 'profile.yaml', 'state.db', 'SOUL.md', 'auth.json')
COLUMNS = {'sessions': {'model', 'started_at', 'last_activity_at'},
           'gateway_heartbeats': {'pid', 'last_heartbeat'},
           'session_turn_leases': {'acquired_at', 'expires_at'}}


def home_path():
    if configured := os.environ.get('HERMES_HOME'):
        return os.path.expanduser(os.path.expandvars(configured))
    if os.name == 'nt':
        base = os.environ.get('LOCALAPPDATA') or str(PureWindowsPath(os.path.expanduser('~'), 'AppData', 'Local'))
        return str(PureWindowsPath(base, 'hermes'))
    return os.path.expanduser('~/.hermes')


def homes():
    active = Path(home_path()).resolve()
    root = active.parent.parent if active.parent.name == 'profiles' else active
    return root, active


def roster(root):
    def identity(p):
        return any((p / name).is_file() and not (p / name).is_symlink() for name in IDENTITY)
    result = [('default', root)] if identity(root) else []
    try:
        for path in sorted((root / 'profiles').iterdir(), key=lambda p: p.name.casefold()):
            if (PROFILE.fullmatch(path.name) and path.name.casefold() != 'default' and
                    path.is_dir() and not path.is_symlink() and path.resolve().parent == root / 'profiles' and identity(path)):
                result.append((path.name, path))
    except OSError:
        pass
    return result


def read_text(path, limit=131072):
    try:
        if not stat.S_ISREG(path.lstat().st_mode):
            return None
        with path.open('rb') as f:
            data = f.read(limit + 1)
        return data.decode('utf-8-sig') if len(data) <= limit else None
    except (OSError, UnicodeError):
        return None


def read_record(path):
    raw = read_text(path)
    try:
        obj = json.loads(raw) if raw is not None else None
        return obj if isinstance(obj, dict) else {}
    except (ValueError, RecursionError):
        return {}


def simple_yaml(path, parent, field):
    # Only a plain, single-line scalar at the exact indentation is understood.
    # Hermes can use more complex config; leave that value undiscovered.
    text = read_text(path) or ''
    if parent:
        match = re.search(rf'(?m)^{parent}:[ \t]*(?:#[^\n]*)?\n((?:[ \t]+[^\n]*\n|\n)*)', text+'\n')
        text = match[1] if match else ''
    for line in text.splitlines():
        match = re.fullmatch(rf'{"  " if parent else ""}{field}:[ \t]*(.+)', line)
        if match:
            value = re.split(r'\s+#', match[1], maxsplit=1)[0].strip().strip('\"\'')
            if value and value[0] not in '[{|>&*!' and value.lower() not in ('null', '~', 'true', 'false'):
                return value
    return None


def live_pid(pid):
    if type(pid) is not int or not 0 < pid < 2**31:
        return None
    if os.name == 'nt':
        from ctypes import wintypes
        k = ctypes.WinDLL('kernel32', use_last_error=True)
        k.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        k.OpenProcess.restype = wintypes.HANDLE
        k.GetExitCodeProcess.argtypes = (wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD))
        k.CloseHandle.argtypes = (wintypes.HANDLE,)
        handle = k.OpenProcess(0x1000, False, pid)
        if not handle:
            return False if ctypes.get_last_error() == 87 else None
        try:
            code = wintypes.DWORD()
            return code.value == 259 if k.GetExitCodeProcess(handle, ctypes.byref(code)) else None
        finally:
            k.CloseHandle(handle)
    try:
        os.kill(pid, 0)  # probe only; never signal a gateway
        return True
    except ProcessLookupError:
        return False
    except OSError:
        return None


def epoch(s, now, iso=False):
    try:
        if iso and isinstance(s, str):
            stamp = dt.datetime.fromisoformat(s.replace('Z', '+00:00'))
            s = stamp.timestamp() if stamp.tzinfo else None
        return s if isinstance(s, (float, int)) and not isinstance(s, bool) and 0 < s <= now + 5 else None
    except (ValueError, OverflowError, OSError):
        return None


def db_snapshot(path, pid, now):
    facts = {}
    try:
        main = path.lstat()
        if not stat.S_ISREG(main.st_mode):
            return facts
        # Never create or recover journal/sidecar files in Hermes data.
        with path.open('rb') as f:
            f.seek(18)
            wal = f.read(2) == b'\x02\x02'
        for suffix in ('-wal', '-shm', '-journal'):
            sibling = path.with_name(path.name + suffix)
            try:
                if not stat.S_ISREG(sibling.lstat().st_mode) or suffix == '-journal':
                    return facts
            except FileNotFoundError:
                if wal:
                    # SQLite's immutable mode would ignore recent WAL commits. Don't guess.
                    return facts if suffix != '-journal' else read_sql(path, pid, now, True)
        return read_sql(path, pid, now, wal)
    except OSError:
        return facts


def read_sql(path, pid, now, wal):
    facts = {}
    uri = path.as_uri() + '?mode=ro&cache=private' + ('' if wal else '&immutable=1')
    try:
        with closing(sqlite3.connect(uri, uri=True, timeout=0, cached_statements=0)) as db:
            db.execute('PRAGMA trusted_schema=OFF')
            if db.execute('PRAGMA trusted_schema').fetchone() != (0,):
                return facts
            db.execute('PRAGMA query_only=ON')
            end = time.monotonic() + .25
            db.set_progress_handler(lambda: int(time.monotonic() >= end), 500)
            db.execute('BEGIN')
            tables = {r[1] for r in db.execute('PRAGMA main.table_list') if r[0] == 'main' and r[2] == 'table'}
            allowed = {}
            for name, fields in COLUMNS.items():
                if name in tables:
                    columns = {row[1] for row in db.execute('PRAGMA main.table_xinfo('+name+')') if row[6] == 0}
                    allowed[name] = fields & columns

            def authorize(action, table, column, database, origin):
                permitted = origin is None and (action == sqlite3.SQLITE_SELECT or
                    (action == sqlite3.SQLITE_FUNCTION and column in ('max', 'coalesce')) or
                    (action == sqlite3.SQLITE_READ and database == 'main' and table in allowed
                     and (column in allowed[table] or not column)))
                return sqlite3.SQLITE_OK if permitted else sqlite3.SQLITE_DENY
            db.set_authorizer(authorize)
            if {'model', 'started_at'} <= allowed.get('sessions', set()):
                activity = ('COALESCE(last_activity_at,started_at)' if 'last_activity_at' in allowed['sessions'] else 'started_at')
                row = db.execute('SELECT model,'+activity+' FROM main.sessions WHERE '+activity+' BETWEEN 0 AND ? ORDER BY '+activity+' DESC LIMIT 1', (now+5,)).fetchone()
                if row:
                    facts.update(model=row[0], last=epoch(row[1], now))
            if COLUMNS['gateway_heartbeats'] <= allowed.get('gateway_heartbeats', set()) and type(pid) is int:
                facts['heartbeat'] = epoch(db.execute('SELECT max(last_heartbeat) FROM main.gateway_heartbeats WHERE pid=?', (pid,)).fetchone()[0], now)
            if COLUMNS['session_turn_leases'] <= allowed.get('session_turn_leases', set()):
                facts['lease'] = db.execute('SELECT 1 FROM main.session_turn_leases WHERE acquired_at BETWEEN 0 AND ? AND expires_at BETWEEN ? AND ? LIMIT 1', (now+5, now, now+86400)).fetchone() is not None
    except (sqlite3.Error, ValueError, OverflowError):
        pass
    return facts


def sample(profile, path, now, shared=None):
    marker = path / 'gateway_state.json'
    runtime = read_record(marker)
    pid = runtime.get('pid')
    if type(pid) is not int:
        pid = read_record(path / 'gateway.pid').get('pid')
    live = live_pid(pid)
    host = shared if isinstance(shared,dict) else runtime
    served = host.get('served_profiles')
    shared_home = isinstance(served,list) and profile in served and any(p != 'default' for p in served)
    if profile != 'default' and live is not True and shared_home:
        runtime = host
        pid = runtime.get('pid')
        live = live_pid(pid)
    elif profile != 'default':
        shared_home = False
    facts = db_snapshot(path / 'state.db', pid, now)
    stamp = epoch(runtime.get('updated_at'), now, iso=True)
    phase, count = runtime.get('gateway_state'), runtime.get('active_agents')
    status = 'unknown'
    if live is False or (live is not True and phase in ('stopped', 'startup_failed') and stamp and now-stamp < 120):
        status = 'offline'
    elif live and phase in ('running', 'degraded') and stamp and now-stamp < 120:
        if facts.get('lease') is True or (not shared_home and type(count) is int and count > 0):
            status = 'working'
        elif type(count) is int and count == 0 and facts.get('lease') is not True:
            status = 'idle'
    elif live and facts.get('heartbeat') and now-facts['heartbeat'] < 90 and facts.get('lease') is True and not runtime:
        status = 'working'  # fresh lease and heartbeat can prove work, not idle
    name = profile
    if profile == 'default':
        name = (simple_yaml(path/'profile.yaml', None, 'display_name') or simple_yaml(path/'config.yaml', 'agent', 'name')
                or simple_yaml(path/'config.yaml', None, 'agent_name') or 'Main')
    name = ''.join(c for c in name if c.isprintable()).strip()[:64] or 'Main'
    model = facts.get('model') or simple_yaml(path/'config.yaml', 'model', 'default') or simple_yaml(path/'config.yaml', None, 'model')
    model = model if isinstance(model, str) and MODEL.fullmatch(model) and not model.startswith(('http:', 'https:')) else None
    return dict(id=profile, name=name, status=status, model=model, last_active=facts.get('last'))
