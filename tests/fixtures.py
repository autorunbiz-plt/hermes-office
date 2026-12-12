import os
import re
import sqlite3
import time
from contextlib import closing
from pathlib import Path


def profile(root, schema, status, pid, name=None):
    root.mkdir(parents=True, exist_ok=True)
    now = time.time()
    (root/'config.yaml').write_text('model:\n  default: demo-small\n'+(f'agent:\n  name: {name}\n' if name else ''), encoding='utf-8')
    import json
    (root/'gateway_state.json').write_text(json.dumps({'pid':pid if status!='offline' else 2147483600,
         'gateway_state':'running', 'updated_at': now if status!='stale' else now-300,
         'active_agents':int(status=='working'), 'exit_reason':'synthetic diagnostic not for display'}), encoding='utf-8')
    with closing(sqlite3.connect(root/'state.db')) as db, db:
        db.executescript(schema)
        db.execute('INSERT INTO sessions (id,source,model,started_at,last_activity_at,title,system_prompt) VALUES (?,?,?,?,?,?,?)',
                   ('private-fixture-key','local','demo-model',now-37,now-17,'must not leave','private fixture content'))
        db.execute('INSERT INTO gateway_heartbeats (backend_id,pid,started_at,last_heartbeat) VALUES (?,?,?,?)', ('fixture',pid,now-40,now-1))
        if status=='working':
            db.execute('INSERT INTO session_turn_leases VALUES (?,?,?,?)',('fixture','fixture',now-8,now+600))


def schema_text():
    p = os.environ.get('OFFICE_TEST_SCHEMA')
    if not p:
        raise RuntimeError('Set OFFICE_TEST_SCHEMA to a separate schema-only SQLite export.')
    full=Path(p).read_text(encoding='utf-8')
    subset=re.findall(r'(?ms)^CREATE TABLE (?:sessions|session_turn_leases|gateway_heartbeats) \(.*?^\);',full)
    if len(subset)!=3:
        raise RuntimeError('Schema-only export is missing one of the required tables.')
    return '\n'.join(subset)
