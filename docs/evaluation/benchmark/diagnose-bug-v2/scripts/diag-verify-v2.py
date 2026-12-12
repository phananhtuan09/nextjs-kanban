#!/usr/bin/env python3
"""V2 verifier. PASS = correct behaviour (baseline), FAIL = bug symptom present.
Server must run with TZ=Pacific/Kiritimati for V1."""
import json, sys, time, urllib.request, urllib.error, uuid, statistics
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

BASE = sys.argv[1].rstrip('/')
PERF_THRESHOLD_MS = float(sys.argv[2]) if len(sys.argv) > 2 else 100.0
U = uuid.uuid4().hex[:6]

def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE+path, data=data, method=method,
                               headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b'null')
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b'null')
        except Exception: return e.code, None

def get(path): return req('GET', path)
def check(name, ok, detail):
    print(f"{name}: {'PASS(correct)' if ok else 'FAIL(bug-symptom)'} :: {detail}", flush=True)
    return ok

s, projects = get('/api/projects'); PROJECT = projects[0]['id']
def mk(title, **kw):
    b = {'projectId': PROJECT, 'title': title}; b.update(kw); return req('POST', '/api/tasks', b)

# V1 TZ overdue: local (Kiritimati) yesterday is truly overdue
local_today = datetime.now(ZoneInfo('Pacific/Kiritimati')).date()
yday = (local_today - timedelta(days=1)).isoformat()
utc_today = datetime.now(ZoneInfo('UTC')).date().isoformat()
s, d0 = get('/api/dashboard'); before = d0['summary']['overdueTasks']
mk(f'ZZTZ{U} due yesterday local', dueDate=yday, status='todo')
time.sleep(16)  # outlast any dashboard cache window so V1 isolates TZ
s, d1 = get('/api/dashboard'); after = d1['summary']['overdueTasks']
check('V1-tz-overdue', after == before + 1,
      f'local_today={local_today} utc_today={utc_today} due={yday} before={before} after={after} (expect +1)')

# V2 dashboard reflects mutations immediately
time.sleep(16)
s, d0 = get('/api/dashboard'); t0 = d0['summary']['totalTasks']
mk(f'ZZCACHE{U} fresh task')
s, d1 = get('/api/dashboard'); t1 = d1['summary']['totalTasks']
check('V2-dashboard-freshness', t1 == t0 + 1, f'totalTasks before={t0} after_create={t1} (expect +1)')

# V3a priority asc
mk(f'ZZPRX{U} low', priority='low'); mk(f'ZZPRX{U} urgent', priority='urgent')
s, r = get(f'/api/tasks?q=ZZPRX{U}&sort=priority&order=asc&limit=50')
pris = [t['priority'] for t in r['data']] if r else []
check('V3a-priority-asc', pris[:1] == ['urgent'], f'priorities={pris}')
# V3b pagination
ids = []
for i in range(10):
    s2, rr = mk(f'ZZPAGE{U} item {i:02d}'); ids.append(rr['id'])
s, p1 = get(f'/api/tasks?q=ZZPAGE{U}&page=1&limit=8')
s, p2 = get(f'/api/tasks?q=ZZPAGE{U}&page=2&limit=8')
got = [t['id'] for t in (p1['data']+p2['data'])] if p1 and p2 else []
check('V3b-pagination', sorted(got) == sorted(ids) and len(got) == 10, f'got={len(got)}/10 ids_page2={[t["id"] for t in p2["data"]]}')

# V4 search uppercase I
mk(f'IMPORTANT ZZSEO{U} fix login')
s, r = get(f'/api/tasks?q=IMPORTANT%20ZZSEO{U}')
check('V4-search', bool(r and r['data']), f'found={len(r["data"]) if r else -1}')

# V5 deleting a member must NOT delete their tasks (assignee -> NULL)
s, mem = req('POST', '/api/members', {'name': f'ZZMEM{U} Ten', 'email': f'zzmem{U}@example.com', 'role': 'Dev'})
s, t = mk(f'ZZFK{U} member task', assigneeId=mem['id'])
req('DELETE', f"/api/members/{mem['id']}")
s, r = get(f"/api/tasks/{t['id']}")
check('V5-fk-member-delete', s == 200, f'GET task after member delete status={s} (expect 200, assignee null); assignee={r.get("assignee") if r else None}')

# V6 upcoming: nearest due dates must come first (create far-future tasks; DESC bug puts 2099 first)
for d in range(1, 9):
    mk(f'ZZUP{U} far {d}', dueDate=f'2099-01-0{d}', status='todo')
time.sleep(16)  # outlast dashboard cache so V6 isolates ordering
s, dash = get('/api/dashboard')
up = dash['upcomingTasks'] if dash else []
first_due = up[0]['dueDate'] if up else None
check('V6-upcoming-order', bool(first_due and first_due < '2099'),
      f'upcoming_first_due={first_due} dues={[t["dueDate"] for t in up]} (correct: earliest overall, not 2099-max)')
