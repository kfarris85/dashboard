#!/usr/bin/env python3
"""Bowl watch (Dec 12 2026).

The college football model prices bowl games blind: it doesn't know which players are opting out,
leaving through the transfer portal, or which teams just changed coaches. Those are the biggest
swings in bowl season. Twice a day (Dec-Jan) this scans ESPN team news for every bowl / playoff team
and writes data/cfb/bowl_watch.json:

  {updated, season, games: {espn_id: {name, date, away:{id,abbr,name}, home:{...},
                                       items: [{team, kind, h, d, link}]}}}

kind = optout | portal | coach | injury. The dashboard shows the headlines on the bowl's card and
holds the ★ / ✓ on bowl games until you tap "Checked".

Usage: python3 scripts/bowl_watch.py [repo_dir]
"""
import sys, os, re, json, time, urllib.request
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor

REPO = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('-') else '.'
OUT = os.path.join(REPO, 'data', 'cfb', 'bowl_watch.json')
API = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football'
UA = {'User-Agent': 'Mozilla/5.0 (model-dashboard bowl watch)'}
NOW = datetime.now(timezone.utc)
LOOKBACK_DAYS = 30

KINDS = [  # first match wins
    ('optout', re.compile(r"\bopt(s|ing|ed)?[- ]out\b|\bskip(s|ping)? (the |his |their )?bowl\b|\bsit(s|ting)? out (the |of the )?bowl\b|"
                          r"\bdeclar(e|es|ed|ing) for (the )?(\d{4} )?(nfl )?draft\b|\bwill not play in\b|\bnot play(ing)? in the\b", re.I)),
    ('portal', re.compile(r"\btransfer portal\b|\benter(s|ed|ing)? the portal\b|\bin the portal\b|\bto transfer\b|\bwill transfer\b", re.I)),
    ('coach', re.compile(r"\b(head coach|coordinator|interim)\b.*\b(fired|hired|named|leav|depart|resign|accept|out|promot|takes)\w*|"
                         r"\b(fired|hires|hired|names|named|resigns|leaves|departs|accepts|promotes)\b.*\b(head coach|coordinator|interim|coach)\b", re.I)),
    ('injury', re.compile(r"\b(out for the bowl|ruled out|season[- ]ending|will miss)\b", re.I)),
]


def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                return json.load(r)
        except Exception as e:
            if i == tries - 1:
                print('  fetch failed', url[:120], repr(e)[:120])
                return None
            time.sleep(2 + 3 * i)


def bowl_games():
    # Bowl season runs mid-December to the title game in late January.
    today = NOW.astimezone(timezone(timedelta(hours=-6))).date()
    season = today.year if today.month >= 7 else today.year - 1        # the January games belong to last year's season
    js = get(f"{API}/scoreboard?seasontype=3&week=1&groups=80&limit=300&dates={season}") or {}
    out = []
    for ev in js.get('events', []) or []:
        if ((ev.get('season') or {}).get('type')) != 3:
            continue
        c = (ev.get('competitions') or [{}])[0]
        if ((c.get('status') or {}).get('type') or {}).get('state') == 'post':
            continue
        cs = c.get('competitors') or []
        def tm(side):
            x = next((t for t in cs if t.get('homeAway') == side), {}) or {}
            t = x.get('team') or {}
            return {'id': str(t.get('id') or ''), 'abbr': t.get('abbreviation') or '', 'name': t.get('displayName') or '',
                    'loc': t.get('location') or '', 'nick': t.get('name') or ''}
        note = ((c.get('notes') or [{}])[0] or {}).get('headline') or ev.get('name') or ''
        out.append({'id': str(ev.get('id')), 'name': note, 'date': ev.get('date'), 'away': tm('away'), 'home': tm('home')})
    return out


def mentions(text, t):
    """The headline has to be about this team, not a league-wide roundup that tags 80 teams."""
    lo = text.lower()
    keys = [t['loc'], t['name'], t['abbr'] if len(t['abbr']) >= 3 else '']
    return any(k and re.search(r'\b' + re.escape(k.lower()) + r'\b', lo) for k in keys)


def team_news(t):
    js = get(f"{API}/news?team={t['id']}&limit=60") or {}
    items, seen = [], set()
    for a in js.get('articles', []) or []:
        h = (a.get('headline') or '').strip()
        desc = (a.get('description') or '').strip()
        try:
            d = datetime.fromisoformat((a.get('published') or '').replace('Z', '+00:00'))
        except ValueError:
            continue
        if NOW - d > timedelta(days=LOOKBACK_DAYS) or not h or h in seen:
            continue
        text = h + ' — ' + desc
        if not mentions(text, t):
            continue
        kind = next((k for k, rx in KINDS if rx.search(text)), None)
        if not kind:
            continue
        seen.add(h)
        link = (((a.get('links') or {}).get('web') or {}).get('href')) or ''
        items.append({'team': t['abbr'] or t['loc'], 'kind': kind, 'h': h, 'd': d.strftime('%Y-%m-%d'), 'link': link})
    return items


def main():
    games = bowl_games()
    print(f'{len(games)} bowl / playoff games not yet played')
    teams = {}
    for g in games:
        for s in ('away', 'home'):
            if g[s]['id']:
                teams[g[s]['id']] = g[s]
    with ThreadPoolExecutor(6) as ex:
        news = dict(zip(teams, ex.map(team_news, teams.values())))
    out = {'updated': NOW.astimezone(timezone(timedelta(hours=-6))).isoformat(timespec='seconds'),
           'how': 'ESPN team news from the last 30 days, headlines about opt-outs, the transfer portal, coaching changes '
                  'and injuries. Headlines only: read the story before trusting it.',
           'games': {}}
    order = {'optout': 0, 'injury': 1, 'coach': 2, 'portal': 3}
    for g in games:
        items = news.get(g['away']['id'], []) + news.get(g['home']['id'], [])
        items.sort(key=lambda x: x['d'], reverse=True)          # newest first ...
        items.sort(key=lambda x: order[x['kind']])              # ... within opt-outs, injuries, coaches, portal
        out['games'][g['id']] = {'name': g['name'], 'date': g['date'],
                                 'away': {k: g['away'][k] for k in ('id', 'abbr', 'name')},
                                 'home': {k: g['home'][k] for k in ('id', 'abbr', 'name')},
                                 'items': items[:12]}
    flagged = sum(1 for v in out['games'].values() if v['items'])
    print(f'{flagged} games with headlines; {sum(len(v["items"]) for v in out["games"].values())} headlines')
    if not games:
        print('no bowl games found - keeping the old file if there is one')
        if os.path.exists(OUT):
            return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, 'w'), indent=1, ensure_ascii=False)


if __name__ == '__main__':
    main()
