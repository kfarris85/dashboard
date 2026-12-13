"""Latest run of every GitHub Actions workflow, for the dashboard's System status page.

    python3 -I scripts/gh_status.py <out.json>

Runs inside "Live Lines & Alerts" (every 15 min) so it rides that job's commit: no extra commits.
The status page used to ask GitHub for the newest 60 runs, which are mostly live-lines and Pages
runs, so daily jobs (NBA, NHL, splits...) never showed. This reads each workflow's own latest run,
for the dashboard and the Streak Board.
"""
import sys, os, json, urllib.request, datetime as dt

TOKEN = os.environ.get("GH_TOKEN", "")
REPOS = ["kfarris85/dashboard", "kfarris85/streak-board"]
MANUAL = {"Drive Access Check", "Send Test Phone Alert"}   # started by hand only

def api(path):
    req = urllib.request.Request("https://api.github.com/" + path, headers={
        "Accept": "application/vnd.github+json", "User-Agent": "gh-status", **({"Authorization": "Bearer " + TOKEN} if TOKEN else {})})
    return json.load(urllib.request.urlopen(req, timeout=20))

out = {"updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "repos": {}}
for repo in REPOS:
    rows = []
    try:
        wfs = api(f"repos/{repo}/actions/workflows?per_page=100").get("workflows", [])
    except Exception as e:
        print(f"{repo}: workflows unreadable ({e})"); continue
    for w in wfs:
        if w.get("state") != "active" or w.get("path", "").startswith("dynamic/"):
            continue   # GitHub's own Pages builds
        try:
            runs = api(f"repos/{repo}/actions/workflows/{w['id']}/runs?per_page=2").get("workflow_runs", [])
        except Exception as e:
            print(f"{repo} {w['name']}: runs unreadable ({e})"); continue
        if not runs:
            rows.append({"name": w["name"], "file": os.path.basename(w["path"]), "manual": w["name"] in MANUAL}); continue
        r = runs[0]
        # the run that is writing this file is still in progress: report the one before it
        if r.get("id") == int(os.environ.get("GITHUB_RUN_ID", "0") or 0) and len(runs) > 1:
            r = runs[1]
        rows.append({"name": w["name"], "file": os.path.basename(w["path"]), "status": r["status"], "concl": r["conclusion"],
                     "t": r.get("updated_at") or r.get("created_at"), "url": r["html_url"], "event": r["event"], "manual": w["name"] in MANUAL})
    out["repos"][repo.split("/")[1]] = rows
    print(f"{repo}: {len(rows)} workflows")
json.dump(out, open(sys.argv[1], "w"), separators=(",", ":"))
