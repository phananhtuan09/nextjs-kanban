#!/usr/bin/env python3
"""Serve the app for one ref from the project's runtime recipe, and stop it again.

start: make a worktree at --ref (or use the checkout), run the recipe's setup steps,
       start the app on its ports, wait for the ready signal, write instance.json.
stop:  run the stop command saved at start, kill the process group, remove the worktree.
"""
import argparse
import json
import os
import re
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

SETUP_TIMEOUT = 1800
ERROR_GRACE = 20
TEMPLATE = re.compile(r"\{([A-Za-z_][A-Za-z0-9_]*)\}")


def load_recipe(path):
    text = Path(path).read_text(encoding="utf-8")
    if path.endswith(".md"):
        # The recipe lives in project-runtime.md as the first ```json block under "## Runtime recipe".
        m = re.search(r"^## Runtime recipe\b.*?```json\n(.*?)```", text, re.S | re.M)
        if not m:
            raise ValueError(f"{path} has no ```json block under '## Runtime recipe'")
        text = m[1]
    recipe = json.loads(text)
    for key in ("start", "ready"):
        if key not in recipe:
            raise ValueError(f"recipe needs '{key}'")
    if recipe.get("resources") not in ("shared", "isolated"):
        raise ValueError("recipe 'resources' is the human's choice: shared or isolated")
    return recipe


def free_port():
    with socket.socket() as s:
        s.bind(("localhost", 0))
        return str(s.getsockname()[1])


def port_open(port):
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("localhost", int(port))) == 0


def fill(value, names):
    return TEMPLATE.sub(lambda m: names.get(m[1], m[0]), value)


def argv(cmd, names):
    return [fill(str(a), names) for a in cmd]


def git(root, *args):
    return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True)


def probe(ready, names, log):
    """(ready?, server-error status or None)."""
    if "log" in ready:
        return log.is_file() and re.search(ready["log"], log.read_text(errors="replace")) is not None, None
    try:
        with urllib.request.urlopen(fill(ready["url"], names), timeout=2) as r:  # nosec B310: local recipe URL
            return r.status < 500, (r.status if r.status >= 500 else None)
    except urllib.error.HTTPError as e:
        return e.code < 500, (e.code if e.code >= 500 else None)
    except (urllib.error.URLError, OSError, ValueError):
        return False, None


def kill_group(pid):
    for sig, wait in ((signal.SIGTERM, 10), (signal.SIGKILL, 5)):
        try:
            os.killpg(pid, sig)
        except (ProcessLookupError, PermissionError):
            return
        end = time.monotonic() + wait
        while time.monotonic() < end:
            try:
                os.killpg(pid, 0)
            except (ProcessLookupError, PermissionError):
                return
            time.sleep(0.2)


def end(proc):
    kill_group(proc.pid)
    try:
        proc.wait(5)
    except subprocess.TimeoutExpired:
        pass


def start(args):
    recipe = load_recipe(args.recipe)
    root = Path(git(".", "rev-parse", "--show-toplevel").stdout.strip() or ".").resolve()
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    state = {"status": "BLOCKED", "ref": args.ref, "out": str(out), "log": str(out / "app.log"), "stop": recipe.get("stop")}

    def finish(status, reason=None):
        state.update(status=status, reason=reason)
        (out / "instance.json").write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
        print(json.dumps({k: state.get(k) for k in ("status", "reason", "url", "sha", "tree")}))
        return 0 if status == "READY" else 1

    tree = None
    if args.ref:
        sha = git(root, "rev-parse", "--verify", args.ref + "^{commit}")
        if sha.returncode:  # a fresh clone may have origin/main but no local main
            sha = git(root, "rev-parse", "--verify", "origin/" + args.ref + "^{commit}")
        if sha.returncode:
            return finish("BLOCKED", f"cannot resolve {args.ref}")
        state["sha"] = sha.stdout.strip()
        tree = out / "worktree"
        added = git(root, "worktree", "add", "--detach", str(tree), state["sha"])
        if added.returncode:
            return finish("BLOCKED", "worktree: " + added.stderr.strip()[:300])
        state["tree"] = str(tree)
        for name in recipe.get("copy", []):  # local untracked files such as .env, never read
            src = root / name
            if src.is_file():
                (tree / name).parent.mkdir(parents=True, exist_ok=True)
                (tree / name).write_bytes(src.read_bytes())
    else:
        state["sha"] = git(root, "rev-parse", "HEAD").stdout.strip()
    base = tree or root
    cwd = base / recipe.get("cwd", ".")
    fresh = bool(args.ref) and recipe["resources"] == "isolated"
    ports = {k: (free_port() if fresh else str(v)) for k, v in recipe.get("ports", {}).items()}
    names = {**ports, "tree": str(base)}
    env = {**ports, **{k: fill(str(v), names) for k, v in recipe.get("env", {}).items()}}
    names = {**env, **names}  # ports and tree win over env values of the same name
    state.update(cwd=str(cwd), ports=ports, env=env, names=names)
    if "url" in recipe["ready"]:
        state["url"] = fill(recipe["ready"]["url"], names)
    full = {**os.environ, **env}
    log = out / "app.log"

    if not args.ref and probe(recipe["ready"], names, log)[0]:
        return finish("READY", "main stack already running; not started here")
    busy = [f"{k}={v}" for k, v in ports.items() if port_open(v)]
    if busy:
        return finish("BLOCKED", "port in use: " + ", ".join(busy) + " (stop the local stack, or use isolated resources)")
    if args.ref:
        with (out / "setup.log").open("w") as setup_log:
            for step in recipe.get("setup", []):
                step = argv(step, names)
                setup_log.write(f"$ {' '.join(step)}\n")
                setup_log.flush()
                try:
                    code = subprocess.run(step, cwd=cwd, env=full, stdout=setup_log, stderr=subprocess.STDOUT, timeout=SETUP_TIMEOUT).returncode
                except (OSError, subprocess.TimeoutExpired) as e:
                    code = f"error: {e}"
                if code != 0:
                    return finish("BLOCKED", f"setup step {step} exited {code}; see setup.log")
    with log.open("w") as fh:
        try:
            proc = subprocess.Popen(argv(recipe["start"], names), cwd=cwd, env=full, stdout=fh, stderr=subprocess.STDOUT, start_new_session=True)
        except OSError as e:
            return finish("BLOCKED", f"start failed: {e}")
    state["pid"] = proc.pid
    limit = recipe.get("timeout", 120)
    begun = time.monotonic()
    failing = None
    while time.monotonic() - begun < limit:
        ok, status = probe(recipe["ready"], names, log)
        if ok:
            state["readySeconds"] = round(time.monotonic() - begun, 1)
            return finish("READY")
        code = proc.poll()
        if code not in (None, 0):  # a detaching start (compose up -d) exits 0 and keeps waiting
            end(proc)
            return finish("BLOCKED", f"start exited {code} before ready; see app.log")
        failing = (failing or time.monotonic()) if status else None
        if failing and time.monotonic() - failing >= ERROR_GRACE:
            end(proc)
            return finish("BLOCKED", f"ready URL answered {status} for {ERROR_GRACE}s; see app.log")
        time.sleep(0.5)
    end(proc)
    return finish("BLOCKED", f"no ready signal within {limit}s; see app.log")


def stop(args):
    out = Path(args.out).resolve()
    state = json.loads((out / "instance.json").read_text(encoding="utf-8"))
    cmd = state["stop"] if "stop" in state else load_recipe(args.recipe).get("stop")  # the stop that matches this start
    full = {**os.environ, **state.get("env", {})}
    if cmd and state.get("pid"):
        try:
            state["stopExit"] = subprocess.run(argv(cmd, state.get("names", {})), cwd=state["cwd"], env=full, capture_output=True, timeout=60).returncode
        except (OSError, subprocess.TimeoutExpired) as e:
            state["stopExit"] = f"error: {e}"
    if state.get("pid"):
        kill_group(state["pid"])
    end = time.monotonic() + 10
    while time.monotonic() < end and any(port_open(p) for p in state.get("ports", {}).values()):
        time.sleep(0.5)
    if state.get("pid"):
        state["portsHeld"] = [k for k, p in state.get("ports", {}).items() if port_open(p)]
    if state.get("tree"):
        root = Path(git(".", "rev-parse", "--show-toplevel").stdout.strip() or ".")
        git(root, "worktree", "remove", "--force", state["tree"])
        git(root, "worktree", "prune")
        state["treeRemoved"] = not Path(state["tree"]).exists()
    state["stopped"] = True
    (out / "instance.json").write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: state.get(k) for k in ("stopped", "portsHeld", "treeRemoved")}))
    return 0 if not state.get("portsHeld") else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    for name in ("start", "stop"):
        p = sub.add_parser(name)
        p.add_argument("--recipe", required=True, help="recipe JSON, or project-runtime.md")
        p.add_argument("--out", required=True, help="directory for instance.json and logs")
        if name == "start":
            p.add_argument("--ref", help="commit to serve from its own worktree; omit for the checkout")
    args = parser.parse_args()
    try:
        return start(args) if args.cmd == "start" else stop(args)
    except (ValueError, OSError, KeyError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
