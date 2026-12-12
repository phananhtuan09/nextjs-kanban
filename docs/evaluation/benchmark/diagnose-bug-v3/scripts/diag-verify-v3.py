#!/usr/bin/env python3
"""V3 fix-mode verifier. Run server with TZ=Pacific/Kiritimati.
Each check PASS = that gold fixed AND baseline behaviour preserved."""
import json, sys, urllib.request, urllib.error, uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

BASE = sys.argv[1].rstrip('/')
U = uuid.uuid4().hex[:6]
def req(m, p, b=None):
    d = json.dumps(b).encode() if b is not None else None
    r = urllib.request.Request(BASE+p, data=d, method=m, headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=30) as x: return x.status, json.loads(x.read() or b'null')
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b'null')
        except Exception: return e.code, None
def get(p): return req('GET', p)
def check(name, ok, detail):
    print(f"{name}: {'PASS' if ok else 'FAIL'} :: {detail}", flush=True); return ok

s, projects = get('/api/projects'); PID = projects[0]['id']
def mk(title, **kw):
    b = {'projectId': PID, 'title': title}; b.update(kw); return req('POST', '/api/tasks', b)

# D1 priority sort both directions
for pri in ['low', 'medium', 'high', 'urgent']:
    mk(f'ZZD1{U} {pri}', priority=pri)
s, r = get(f'/api/tasks?q=ZZD1{U}&sort=priority&order=asc&limit=50')
asc = [t['priority'] for t in r['data']] if r else []
s, r = get(f'/api/tasks?q=ZZD1{U}&sort=priority&order=desc&limit=50')
desc = [t['priority'] for t in r['data']] if r else []
check('D1a-asc', asc == ['urgent','high','medium','low'], f'asc={asc}')
check('D1b-desc', desc == ['low','medium','high','urgent'], f'desc={desc}')

# D2 dashboard overdue: done excluded AND local-yesterday counted (TZ=Kiritimati)
local_today = datetime.now(ZoneInfo('Pacific/Kiritimati')).date()
yday = (local_today - timedelta(days=1)).isoformat()
s, d0 = get('/api/dashboard'); before = d0['summary']['overdueTasks']
mk(f'ZZD2{U} done old', status='done', dueDate='2020-01-01')
s, d1 = get('/api/dashboard'); after_done = d1['summary']['overdueTasks']
check('D2a-done-excluded', after_done == before, f'before={before} after_done_create={after_done}')
mk(f'ZZD2{U} todo yday', status='todo', dueDate=yday)
s, d2 = get('/api/dashboard'); after_todo = d2['summary']['overdueTasks']
check('D2b-local-yday-counted', after_todo == after_done + 1,
      f'local_today={local_today} utc={datetime.now(ZoneInfo("UTC")).date()} due={yday} after_done={after_done} after_todo={after_todo}')

# D3 search suite: bug fixed + baseline behaviours preserved
mk(f'IMPORTANT ZZEXE{U} fix login')
mk(f'Đo lường ZZVIE{U} hệ thống')
def found(q):
    s, r = get('/api/tasks?q=' + urllib.request.quote(q))
    return len(r['data']) if r else -1
check('D3a-IMPORTANT-upper', found(f'IMPORTANT ZZEXE{U}') >= 1, f'q=IMPORTANT... found={found(f"IMPORTANT ZZEXE{U}")}')
check('D3b-important-lower', found(f'important zzexe{U.lower()}') >= 1, 'q=important found>=1')
check('D3c-viet-exact-case', found(f'Đo lường ZZVIE{U}') >= 1, 'q=Đo lường exact found>=1')
check('D3d-description-term', found(f'ZZVIE{U}') >= 1, 'q=ZZVIE found>=1')
