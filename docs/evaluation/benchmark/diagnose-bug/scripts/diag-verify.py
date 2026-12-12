#!/usr/bin/env python3
"""Verifier for diagnose-bug benchmark. Expectation = CORRECT behaviour.
PASS = correct (baseline), FAIL = bug symptom present (buggy branch)."""
import json, sys, time, urllib.request, urllib.error, uuid

BASE = sys.argv[1].rstrip('/')
U = uuid.uuid4().hex[:6]

def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE+path, data=data, method=method,
                               headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(r, timeout=20) as resp:
            return resp.status, json.loads(resp.read() or b'null')
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b'null')
        except Exception: return e.code, None

def get(path): return req('GET', path)
results = {}
def check(name, ok, detail):
    results[name] = {'correct': bool(ok), 'detail': detail}
    print(f"{name}: {'PASS(correct)' if ok else 'FAIL(bug-symptom)'} :: {detail}", flush=True)

s, projects = get('/api/projects')
PROJECT = projects[0]['id']
print('project', PROJECT, 'prefix', U)

def mk_task(title, **kw):
    body = {'projectId': PROJECT, 'title': title}; body.update(kw)
    return req('POST', '/api/tasks', body)

# B1 priority sort asc: urgent first
mk_task(f'BNPRI{U} low task', priority='low')
time.sleep(1.1)
mk_task(f'BNPRI{U} urgent task', priority='urgent')
s, r = get(f'/api/tasks?q=BNPRI{U}&sort=priority&order=asc&limit=50')
titles = [t['title'] for t in r['data']] if r else []
pris = [t['priority'] for t in r['data']] if r else []
check('B1-priority-sort', pris[:1]==['urgent'], f'priorities={pris}')

# B2 title 1 char rejected
s, r = mk_task('A')
check('B2-title-minlen', s==400, f'status={s} body={r}')
if s==201 and r and r.get('id'): req('DELETE', f"/api/tasks/{r['id']}")

# B3 pagination page2 completeness (10 tasks, limit 8, default sort created_at desc)
ids = []
for i in range(10):
    s, r = mk_task(f'BNPAGE{U} item {i:02d}')
    ids.append(r['id']); time.sleep(0.05)
s, p1 = get(f'/api/tasks?q=BNPAGE{U}&page=1&limit=8')
s, p2 = get(f'/api/tasks?q=BNPAGE{U}&page=2&limit=8')
got = [t['id'] for t in (p1['data']+p2['data'])] if p1 and p2 else []
check('B3-pagination', sorted(got)==sorted(ids) and len(got)==10,
      f'page1={[t["id"] for t in p1["data"]]} page2={[t["id"] for t in p2["data"]]} created={ids}')

# B4 search uppercase IMPORTANT
mk_task(f'IMPORTANT BNSEO{U} fix login')
s, r = get(f'/api/tasks?q=IMPORTANT%20BNSEO{U}')
found = len(r['data']) if r else -1
s2, r2 = get(f'/api/tasks?q=important%20bnseo{U.lower()}')
found2 = len(r2['data']) if r2 else -1
check('B4-search-uppercase-I', found>=1, f'q=IMPORTANT found={found}; q=important found={found2}')

# B5 dashboard overdue must not count done tasks (delta)
s, d0 = get('/api/dashboard'); before = d0['summary']['overdueTasks']
mk_task(f'BNOVER{U} done overdue', status='done', dueDate='2020-01-01')
s, d1 = get('/api/dashboard'); after = d1['summary']['overdueTasks']
check('B5-dashboard-overdue-done', after==before, f'before={before} after={after}')

# B6 bulk updatedCount with nonexistent id
s, t = mk_task(f'BNBULK{U} target')
tid = t['id']
s, r = req('PATCH', '/api/tasks/bulk', {'ids':[tid, 999999], 'status':'in_progress'})
check('B6-bulk-count', r.get('updatedCount')==1, f'status={s} updatedCount={r.get("updatedCount") if r else None}')

# B7 subtask PATCH bumps parent updated_at (ordering by updated_at desc)
s, a = mk_task(f'BNSUBA{U} older'); time.sleep(2.2)
s, sub = req('POST', f"/api/tasks/{a['id']}/subtasks", {'title': f'sub {U}'})
s, b = mk_task(f'BNSUBB{U} newer'); time.sleep(2.2)
s, sup = req('PATCH', f"/api/subtasks/{sub['id']}", {'completed': True})
time.sleep(0.3)
s, lst = get(f'/api/tasks?q=BNSUB&sort=updated_at&order=desc&limit=50')
order = [t['id'] for t in lst['data'] if str(t['title']).startswith('BNSUB')] if lst else []
check('B7-subtask-updated-at', order[:1]==[a['id']], f'order={order} expected-first={a["id"]} subtask_patch_status={s}')

# B8 PATCH tagIds replaces tags
s, tg = req('POST', '/api/tags', {'name': f'BNTag1{U}'})
s, tg2 = req('POST', '/api/tags', {'name': f'BNTag2{U}'})
t1, t2 = tg['id'], tg2['id']
s, t = mk_task(f'BNTAG{U} tagged', tagIds=[t1])
s, patched = req('PATCH', f"/api/tasks/{t['id']}", {'tagIds':[t2]})
tagids = sorted(x['id'] for x in patched.get('tags',[])) if patched else []
check('B8-tags-replace', tagids==[t2], f'tags_after_patch={tagids} expected=[{t2}] (was [{t1}])')

print('SUMMARY', json.dumps({k: v['correct'] for k, v in results.items()}))
