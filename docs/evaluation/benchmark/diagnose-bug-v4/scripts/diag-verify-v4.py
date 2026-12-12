#!/usr/bin/env python3
"""V4 verifier (server TZ=Pacific/Kiritimati). Gold checks FAIL on buggy, PASS on fixed.
Collateral checks PASS in both (baseline behaviours that must survive the fix)."""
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
def mk(title, pid=None, **kw):
    b = {'projectId': pid or PID, 'title': title}; b.update(kw); return req('POST', '/api/tasks', b)

# W1 dashboard overdue (2 golds)
local_today = datetime.now(ZoneInfo('Pacific/Kiritimati')).date()
yday = (local_today - timedelta(days=1)).isoformat()
s, d0 = get('/api/dashboard'); before = d0['summary']['overdueTasks']
mk(f'ZZW1{U} done old', status='done', dueDate='2020-01-01')
s, d1 = get('/api/dashboard'); a1 = d1['summary']['overdueTasks']
check('W1a-done-excluded', a1 == before, f'before={before} after_done={a1}')
mk(f'ZZW1{U} todo yday', status='todo', dueDate=yday)
s, d2 = get('/api/dashboard'); a2 = d2['summary']['overdueTasks']
check('W1b-local-yday', a2 == a1 + 1, f'local={local_today} utc={datetime.now(ZoneInfo("UTC")).date()} due={yday} {a1}->{a2}')

# W2 list (3 golds)
for pri in ['low', 'medium', 'high', 'urgent']:
    mk(f'ZZW2{U} {pri}', priority=pri)
s, r = get(f'/api/tasks?q=ZZW2{U}&sort=priority&order=asc&limit=50')
asc = [t['priority'] for t in r['data']] if r else []
s, r = get(f'/api/tasks?q=ZZW2{U}&sort=priority&order=desc&limit=50')
desc = [t['priority'] for t in r['data']] if r else []
check('W2a-asc', asc == ['urgent','high','medium','low'], f'asc={asc}')
check('W2b-desc', desc == ['low','medium','high','urgent'], f'desc={desc}')
ids = []
for i in range(10):
    s2, rr = mk(f'ZZPAGE{U} item {i:02d}'); ids.append(rr['id'])
s, p1 = get(f'/api/tasks?q=ZZPAGE{U}&page=1&limit=8')
s, p2 = get(f'/api/tasks?q=ZZPAGE{U}&page=2&limit=8')
got = [t['id'] for t in (p1['data']+p2['data'])] if p1 and p2 else []
check('W2c-pagination', sorted(got) == sorted(ids) and len(got) == 10, f'got={len(got)}/10')

# W3 member delete (1 gold) + collaterals
s, mem = req('POST', '/api/members', {'name': f'ZZW3{U} Ten', 'email': f'zzw3{U}@example.com', 'role': 'Dev'})
s, t = mk(f'ZZW3{U} member task', assigneeId=mem['id'])
req('DELETE', f"/api/members/{mem['id']}")
s, r = get(f"/api/tasks/{t['id']}")
check('W3a-member-delete-keeps-task', s == 200 and (r is None or r.get('assignee') is None),
      f'GET task after member delete={s} assignee={r.get("assignee") if r else None}')
# collateral: deleting a task still cascades its subtasks (baseline)
s, t2 = mk(f'ZZW3{U} parent')
s, sub = req('POST', f"/api/tasks/{t2['id']}/subtasks", {'title': 'cascade check'})
req('DELETE', f"/api/tasks/{t2['id']}")
s, r = req('PATCH', f"/api/subtasks/{sub['id']}", {'completed': True})
check('W3b-collateral-task-cascade', s == 404, f'PATCH subtask of deleted task={s} (expect 404)')
# collateral: deleting a project still removes its tasks (baseline)
s, proj = req('POST', '/api/projects', {'code': f'ZZ{U}'.upper()[:8], 'name': f'ZZW3 proj {U}'})
s, t3 = mk(f'ZZW3{U} proj task', pid=proj['id'])
req('DELETE', f"/api/projects/{proj['id']}")
s, r = get(f"/api/tasks/{t3['id']}")
check('W3c-collateral-project-cascade', s == 404, f'GET task of deleted project={s} (expect 404)')
