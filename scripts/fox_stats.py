"""Fox Sports season team stats, as a second source next to ESPN (the owner, Dec 14 2026).

    python3 -I scripts/fox_stats.py <repo dir>

Reads Fox Sports' public scores pages for the next few days, opens each upcoming game's page and keeps the
"team stats" comparison Fox prints before the game:
  NFL                 PTS/G, PASS YARDS (net of sacks), RUSH YARDS, OPP PTS/G, OPP PASS YARDS, OPP RUSH YARDS
  NBA / college hoops PPG, RPG, APG, TPG, PPG Allowed (+ the conference standing line)
  NHL                 GPG, SPG (shots), SV, A, GAA (+ standing)
Player rows on the same panel are skipped. Writes data/fox_stats.json; the dashboard shows these next to ESPN's
numbers and flags any that disagree. Only the server-rendered HTML is read (no private API, no keys), at most
one page every 1.2 s, and only pages robots.txt allows (game pages and scores pages).
"""
import sys, os, re, json, time, datetime as dt, urllib.request
from html.parser import HTMLParser

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = os.path.join(ROOT, 'data', 'fox_stats.json')
BASE = 'https://www.foxsports.com'
UA = 'Mozilla/5.0 (compatible; kfarris85-dashboard/1.0; +https://kfarris85.github.io/dashboard/)'
SPORTS = {   # dashboard league -> Fox path, days ahead to look (daily sports use ?date=)
    'nfl': ('nfl', None), 'cfb': ('college-football', None),
    'nba': ('nba', 2), 'cbb': ('college-basketball', 2), 'nhl': ('nhl', 2),
}
MON = {m: i + 1 for i, m in enumerate(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'])}
NUM = re.compile(r'^[+-]?\d*\.?\d+%?$')

def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html'})
            with urllib.request.urlopen(req, timeout=25) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception as e:
            err = e; time.sleep(2 + 3 * i)
    raise err

class Panel(HTMLParser):
    """Collects the team names, standing lines and comparison rows from a Fox game page."""
    VOID = {'img', 'br', 'hr', 'meta', 'link', 'input', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr'}
    ROW = {'stats-comparison-row', 'team-comparison-row'}
    CELL = {'comparison-data', 'comparison-text', 'matchup-comparison-data', 'matchup-comparison-text'}
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []; self.caps = []; self.rows = []; self.teams = []; self.stand = []; self.row = None
    def handle_starttag(self, tag, attrs):
        if tag in self.VOID: return
        cls = set((dict(attrs).get('class') or '').split())
        kind = 'row' if cls & self.ROW else 'cell' if cls & self.CELL else 'team' if 'matchup-team-name' in cls else 'stand' if 'matchup-team-byline' in cls else None
        if kind == 'row': self.row = []
        if kind in ('cell', 'team', 'stand'): self.caps.append([kind, len(self.stack), []])
        self.stack.append((tag, kind))
    def handle_endtag(self, tag):
        if not self.stack: return
        # pop to the matching tag (tolerates sloppy markup)
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                while len(self.stack) > i:
                    t, kind = self.stack.pop(); depth = len(self.stack)
                    if kind in ('cell', 'team', 'stand'):
                        for c in list(self.caps):
                            if c[1] == depth:
                                self.caps.remove(c); txt = ' '.join(''.join(c[2]).split())
                                if kind == 'cell' and self.row is not None: self.row.append(txt)
                                elif kind == 'team': self.teams.append(txt)
                                elif kind == 'stand': self.stand.append(txt)
                    elif kind == 'row' and self.row is not None:
                        self.rows.append(self.row); self.row = None
                break
    def handle_data(self, d):
        for c in self.caps: c[2].append(d)

def parse_game(html):
    p = Panel(); p.feed(html)
    stats = []
    for r in p.rows:
        if len(r) != 3: continue
        a, lab, h = r
        if NUM.match(a.replace(',', '')) and NUM.match(h.replace(',', '')) and lab and not NUM.match(lab):
            stats.append([lab, a, h])
    teams = []
    for t in p.teams:
        if t and t not in teams: teams.append(t)
    return {'teams': teams[:2], 'standing': p.stand[:2], 'stats': stats}

def slug_date(slug, year_hint):
    m = re.search(r'-(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)-(\d{1,2})-(\d{4})', slug)
    if not m: return None
    return dt.date(int(m.group(3)), MON[m.group(1)], int(m.group(2)))

def main():
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=-6))).date()   # Central (the owner's day)
    try: old = json.load(open(OUT))
    except Exception: old = {'games': []}
    keep = {g['fox']: g for g in old.get('games', []) if g.get('date') and dt.date.fromisoformat(g['date']) >= today - dt.timedelta(days=1)}
    seen = 0; fetched = 0; errors = []
    for lg, (path, days) in SPORTS.items():
        pages = [f'{BASE}/{path}/scores'] if days is None else [f'{BASE}/{path}/scores?date={(today + dt.timedelta(days=k)).isoformat()}' for k in range(days + 1)]
        links = {}
        for u in pages:
            try: h = get(u)
            except Exception as e: errors.append(f'{lg} scores: {type(e).__name__}'); continue
            for m in re.finditer(r'href="(/[a-z0-9-]+/([a-z0-9-]+)-game-boxscore-(\d+))"', h):
                links[m.group(3)] = (m.group(1), m.group(2))
            time.sleep(1.2)
        for fid, (href, slug) in links.items():
            d = slug_date(slug, today.year)
            if not d or d < today or d > today + dt.timedelta(days=3): continue
            seen += 1
            try: h = get(BASE + href)
            except Exception as e: errors.append(f'{lg} {fid}: {type(e).__name__}'); continue
            fetched += 1; time.sleep(1.2)
            g = parse_game(h)
            if not g['stats']: continue        # no pre-game panel (already started, or Fox hasn't posted it)
            keep[fid] = {'lg': lg, 'fox': fid, 'date': d.isoformat(), 'slug': re.sub(r'^week-\d+-', '', slug), 'url': BASE + href,
                         'teams': g['teams'], 'standing': g['standing'], 'stats': g['stats']}
    games = sorted(keep.values(), key=lambda g: (g['date'], g['lg'], g['fox']))
    out = {'updated': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'), 'source': 'foxsports.com game pages (pre-game team stats panel)', 'games': games}
    by = {}
    for g in games: by[g['lg']] = by.get(g['lg'], 0) + 1
    print(f'upcoming game pages {seen}, fetched {fetched}, with stats {len(games)} {by}; errors {len(errors)}')
    for e in errors[:10]: print('  ', e)
    if not games and old.get('games'):
        print('nothing parsed; keeping the old file'); return 1 if fetched else 0
    new = json.dumps(out, indent=1, ensure_ascii=False)
    oldc = json.dumps({**old, 'updated': None}, sort_keys=True) if old else ''
    if oldc == json.dumps({**out, 'updated': None}, sort_keys=True): print('no change'); return 0
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, 'w').write(new)
    return 0

if __name__ == '__main__':
    sys.exit(main())
