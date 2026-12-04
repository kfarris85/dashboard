"""Dashboard Clock: starts the frequent jobs on time (GitHub Actions workflow "Dashboard Clock").

    python3 -I scripts/clock.py [--minutes 340] [--dry-run START_ISO]

GitHub skips or delays most cron runs of busy schedules (measured Dec 4 2026: "Live Lines & Alerts",
due 96 times a day, started 17 times; "Dashboard Data Publish", due 26 times, started 5). A job started
on demand (workflow_dispatch) is not dropped, so this one long job wakes every minute and starts:

  live.yml     at :04 :19 :34 :49 every hour           (same as its own schedule)
  publish.yml  at :07 :37, 15:00-03:59 UTC, mode=live   (same as its own schedule)

It runs for --minutes (default 340, under GitHub's 6-hour limit), then starts the next Clock run.
The workflows keep their own schedules as a backup; duplicates are harmless (publish commits only
when something changed, alerts are sent once, both use concurrency groups).
--dry-run START_ISO prints what it would start over the period, without waiting or calling GitHub.
"""
import sys, os, time, subprocess, datetime as dt

MINUTES = int(sys.argv[sys.argv.index("--minutes") + 1]) if "--minutes" in sys.argv else 340
DRY = sys.argv[sys.argv.index("--dry-run") + 1] if "--dry-run" in sys.argv else None
JOBS = [
    ("live.yml", lambda t: t.minute in (4, 19, 34, 49), []),
    ("publish.yml", lambda t: t.minute in (7, 37) and (t.hour >= 15 or t.hour <= 3), ["-f", "mode=live"]),
]

def dispatch(wf, extra, now):
    if DRY: print(f"{now:%a %H:%M} UTC  start {wf} {' '.join(extra)}".rstrip()); return True
    r = subprocess.run(["gh", "workflow", "run", wf, "--ref", os.environ.get("GITHUB_REF_NAME", "main"), *extra], capture_output=True, text=True)
    print(f"{now:%H:%M:%S} UTC  start {wf}: {'ok' if r.returncode == 0 else 'FAILED ' + (r.stderr or r.stdout).strip()[:200]}", flush=True)
    return r.returncode == 0

def main():
    start = dt.datetime.fromisoformat(DRY).replace(tzinfo=dt.timezone.utc) if DRY else dt.datetime.now(dt.timezone.utc)
    end = start + dt.timedelta(minutes=MINUTES); fired = set(); fails = 0
    t = start
    while t < end:
        slot = t.replace(second=0, microsecond=0)
        for wf, due, extra in JOBS:
            k = (wf, slot)
            if due(slot) and k not in fired:
                fired.add(k)
                if not dispatch(wf, extra, slot): fails += 1
        if DRY: t += dt.timedelta(minutes=1)
        else:
            time.sleep(max(1.0, 60 - dt.datetime.now(dt.timezone.utc).second + 0.5))   # wake just after each minute
            t = dt.datetime.now(dt.timezone.utc)
    # hand off to the next Clock run so the chain keeps going
    dispatch("clock.yml", [], end if DRY else dt.datetime.now(dt.timezone.utc))
    if fails: print(f"{fails} starts failed"); sys.exit(1)

if __name__ == "__main__":
    main()
