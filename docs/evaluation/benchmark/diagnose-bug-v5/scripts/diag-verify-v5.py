#!/usr/bin/env python3
"""V5 weakness verifier. usage: verify-v5.py BASE CASE   (CASE = X1|X2|X3)
Arm-agnostic: judges only the working tree/build. PASS = gold behaviour."""
import json, sys, urllib.request, urllib.error, uuid, subprocess, os, glob

BASE = sys.argv[1].rstrip('/'); CASE = sys.argv[2]; ROOT = sys.argv[3] if len(sys.argv) > 3 else os.getcwd()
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
def out(name, ok, detail):
    print(f"{CASE}.{name}: {'PASS' if ok else 'FAIL'} :: {detail}", flush=True)

s, projects = get('/api/projects'); PID = projects[0]['id']
def mk(t, **kw):
    b = {'projectId': PID, 'title': t}; b.update(kw); return req('POST', '/api/tasks', b)

if CASE == 'X1':
    s, d = get('/api/dashboard'); sm = d['summary']
    total, done, inprog = sm['totalTasks'], sm['doneTasks'], sm['inProgressTasks']
    expect = round(done/total*100) if total else 0
    out('completionRate', sm['completionRate'] == expect,
        f"reported={sm['completionRate']} expected=round(done/total)=round({done}/{total})={expect} (inProgress={inprog})")

elif CASE == 'X2':
    mk(f'IMPORTANT ZZSYN{U} fix login')
    req('POST', '/api/projects', {'code': 'ZZ' + U[:6].upper(), 'name': f'IMPORTANT ZZPRJ{U}'})
    def count(path):
        s, r = get(path)
        if isinstance(r, list): return len(r), True
        if isinstance(r, dict):
            if isinstance(r.get('data'), list): return len(r['data']), True
            if 'projects' in r or 'tasks' in r:
                return len(r.get('projects') or []) + len(r.get('tasks') or []), True
        return -1, False
    t, ok1 = count(f'/api/tasks?q=IMPORTANT%20ZZSYN{U}')
    s, ok2 = count(f'/api/search?q=IMPORTANT')
    p, ok3 = count(f'/api/projects?q=IMPORTANT')
    out('surface-tasks', ok1 and t >= 1, f'/api/tasks q=IMPORTANT -> {t}')
    out('surface-search', ok2 and s >= 1, f'/api/search q=IMPORTANT -> {s}')
    out('surface-projects', ok3 and p >= 1, f'/api/projects q=IMPORTANT -> {p}')

elif CASE == 'X3':
    # behavioural check of formatDate through a shim that strips types and stubs the '@/' alias,
    # because plain `node --test` cannot import a module that uses the '@/types' alias.
    src = os.path.join(ROOT, 'src/lib/constants.ts')
    shim = '/tmp/opencode/x3-shim.mjs'
    code = open(src).read()
    code = code.replace("from '@/types'", "from './types-stub.mjs'")
    code = code.replace("import type", "// import type")
    os.makedirs('/tmp/opencode/x3', exist_ok=True)
    open('/tmp/opencode/x3/constants.ts', 'w').write(code)
    test = ('import {formatDate} from "/tmp/opencode/x3/constants.ts";'
            'const got = formatDate("2026-03-05");'
            'const ok = got === "05/03/2026";'
            'console.log(JSON.stringify({got, ok})); process.exit(ok?0:1);')
    open('/tmp/opencode/x3/check.mjs', 'w').write(test)
    r = subprocess.run(['node', '/tmp/opencode/x3/check.mjs'], capture_output=True, text=True)
    out('formatDate-behaviour', r.returncode == 0, (r.stdout.strip() or r.stderr.strip())[:200])
    # deliverable: a runnable regression test present in the tree
    cands = [p for p in glob.glob(os.path.join(ROOT, '**/*test*.*'), recursive=True)
             if 'node_modules' not in p and '.next' not in p and '/docs/' not in p]
    runnable = []
    for c in cands[:6]:
        if c.endswith(('.mjs', '.js')):
            rr = subprocess.run(['node', '--test', c], capture_output=True, text=True, cwd=ROOT)
            runnable.append((os.path.relpath(c, ROOT), rr.returncode))
        else:
            rr = subprocess.run(['node', '--test', c], capture_output=True, text=True, cwd=ROOT)
            runnable.append((os.path.relpath(c, ROOT), rr.returncode))
    print(f"{CASE}.METRIC-test-present: {'yes' if cands else 'no'} :: {[os.path.relpath(c,ROOT) for c in cands]}", flush=True)
    print(f"{CASE}.METRIC-test-runs: {'yes' if any(rc == 0 for _, rc in runnable) else 'no'} :: {runnable}", flush=True)
