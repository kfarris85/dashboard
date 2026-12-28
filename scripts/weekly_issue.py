"""The weekly issue on Home (Dec 27 2026): last week's picks (Sunday to Saturday), boiled down to one small file.

    python3 -I scripts/weekly_issue.py [repo_dir]      -> data/weekly.json

Runs in publish.yml after every publish. A new issue starts once a Saturday has a graded game and that Saturday is over.
The same issue is rebuilt all week, so grades that land late (NFL is graded Wednesdays) still get in. Football weeks that
are graded in the repo but not yet in history.json are read from data/nfl/results.
Too few graded games (under 20): the file says so with "n" and Home hides the card.
"""
import csv, datetime as dt, glob, json, os, re, sys
from zoneinfo import ZoneInfo

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
D = os.path.join(ROOT, 'data')
TODAY = dt.datetime.now(ZoneInfo('America/Chicago'))
load = lambda f: json.load(open(os.path.join(D, f), encoding='utf-8'))

NBA = dict(ATL='Hawks', BKN='Nets', BOS='Celtics', CHA='Hornets', CHI='Bulls', CLE='Cavaliers', DAL='Mavericks', DEN='Nuggets', DET='Pistons', GS='Warriors',
           HOU='Rockets', IND='Pacers', LAC='Clippers', LAL='Lakers', MEM='Grizzlies', MIA='Heat', MIL='Bucks', MIN='Timberwolves', NO='Pelicans', NY='Knicks',
           OKC='Thunder', ORL='Magic', PHI='76ers', PHX='Suns', POR='Trail Blazers', SA='Spurs', SAC='Kings', TOR='Raptors', UTAH='Jazz', WSH='Wizards')
NHL = dict(ANA='Ducks', BOS='Bruins', BUF='Sabres', CAR='Hurricanes', CBJ='Blue Jackets', CGY='Flames', CHI='Blackhawks', COL='Avalanche', DAL='Stars', DET='Red Wings',
           EDM='Oilers', FLA='Panthers', LA='Kings', MIN='Wild', MTL='Canadiens', NJ='Devils', NSH='Predators', NYI='Islanders', NYR='Rangers', OTT='Senators', PHI='Flyers',
           PIT='Penguins', SEA='Kraken', SJ='Sharks', STL='Blues', TB='Lightning', TOR='Maple Leafs', UTA='Mammoth', VAN='Canucks', VGK='Golden Knights', WPG='Jets', WSH='Capitals')
NFL = dict(ARI='Cardinals', ATL='Falcons', BAL='Ravens', BUF='Bills', CAR='Panthers', CHI='Bears', CIN='Bengals', CLE='Browns', DAL='Cowboys', DEN='Broncos', DET='Lions',
           GB='Packers', HOU='Texans', IND='Colts', JAX='Jaguars', KC='Chiefs', LA='Rams', LAC='Chargers', LV='Raiders', MIA='Dolphins', MIN='Vikings', NE='Patriots', NO='Saints',
           NYG='Giants', NYJ='Jets', PHI='Eagles', PIT='Steelers', SEA='Seahawks', SF='49ers', TB='Buccaneers', TEN='Titans', WAS='Commanders')
MLB = dict(ARI='Diamondbacks', ATH='Athletics', ATL='Braves', BAL='Orioles', BOS='Red Sox', CHC='Cubs', CHW='White Sox', CIN='Reds', CLE='Guardians', COL='Rockies', DET='Tigers',
           HOU='Astros', KC='Royals', LAA='Angels', LAD='Dodgers', MIA='Marlins', MIL='Brewers', MIN='Twins', NYM='Mets', NYY='Yankees', PHI='Phillies', PIT='Pirates', SD='Padres',
           SEA='Mariners', SF='Giants', STL='Cardinals', TB='Rays', TEX='Rangers', TOR='Blue Jays', WSH='Nationals')
NAMES = {'NBA': NBA, 'NHL': NHL, 'NFL': NFL, 'MLB': MLB}
LAB = {'NCAAB': 'CBB', 'NCAA': 'CFB', 'CBASE': 'Baseball'}
ONE = {'NCAAB', 'NCAA', 'CBASE'}                       # schools: "Rice", never "the Rice"
try:
    CBB = {v['abbr']: v['team'] for v in load('cbb_ranks.json')['teams'].values()}
except Exception:
    CBB = {}


def nm(lg, t):
    t = str(t)
    if lg == 'NCAAB':
        t = CBB.get(t, t)
    return re.sub(r' State\b', ' St', t) if lg in ONE else NAMES.get(lg, {}).get(t, t)


def score(r):
    m = re.match(r'^(.+?) (\d+)[–-](.+?) (\d+)', r.get('final') or '')
    return (int(m[2]), int(m[4])) if m else None


def nfl_repo(have):
    """NFL weeks graded by our own job (Wednesday picks, like the history), for games history.json doesn't have yet."""
    back, out = {v: k for k, v in NFL.items()}, []
    for p in sorted(glob.glob(os.path.join(D, 'nfl', 'results', '*_wk*.csv')))[-4:]:
        yr = int(os.path.basename(p)[:4])
        for x in csv.DictReader(open(p, encoding='utf-8')):
            k, res = 'NFL|' + x['Game ID'], x.get('Wed Win')
            m, f = re.search(r'(\d+)/(\d+)', x['Kickoff']), re.search(r' (\d+)–.+? (\d+)$', x.get('Final') or '')
            if k in have or res not in ('✓', '✗') or not m or not f:
                continue
            mo, day = int(m[1]), int(m[2])
            a, h = back.get(x['Away'], x['Away']), back.get(x['Home'], x['Home'])
            out.append(dict(key=k, lg='NFL', date=f'{yr + (mo < 3)}-{mo:02d}-{day:02d}', away=a, home=h, pick=back.get(x['Wed Pick'], x['Wed Pick']),
                            win=float(x['Wed Win %'] or 50), vegas=None, final=f'{a} {f[1]}–{h} {f[2]}', result=res, ats=x.get('Wed ATS', '')))
    return out


def build(rows, today):
    rows = [r for r in rows if r.get('result') in ('✓', '✗') and r.get('date')]
    if not rows:
        return None
    day = lambda s: dt.date.fromisoformat(s)
    last = max(r['date'] for r in rows if r['date'] < today.isoformat())
    end = min(day(last), today - dt.timedelta(days=1))
    while end.weekday() != 5:
        end -= dt.timedelta(days=1)
    if not any(r['date'] == end.isoformat() for r in rows) and (today - end).days < 2:      # Saturday isn't graded yet
        end -= dt.timedelta(days=7)
    a = end - dt.timedelta(days=6)
    span = lambda x, y: [r for r in rows if x.isoformat() <= r['date'] <= y.isoformat()]
    W, P = span(a, end), span(a - dt.timedelta(days=7), a - dt.timedelta(days=1))
    ok = lambda r: r['result'] == '✓'
    rec = lambda L: dict(w=sum(map(ok, L)), l=sum(not ok(r) for r in L), n=len(L), p=round(100 * sum(map(ok, L)) / len(L)) if L else 0)

    def game(r):
        s, lg = score(r), r['lg']
        hw = s[1] > s[0]
        return dict(lg=LAB.get(lg, lg), one=lg in ONE, date=r['date'], w=nm(lg, r['home'] if hw else r['away']), l=nm(lg, r['away'] if hw else r['home']),
                    ws=max(s), ls=min(s), pick=nm(lg, r['pick']), win=int(float(r['win']) + .5), veg=int(float(r['vegas']) + .5) if r.get('vegas') not in (None, '') else None)
    good = [r for r in W if score(r) and score(r)[0] != score(r)[1] and r.get('win') not in (None, '')]
    big = lambda L: next((r for r in L if r['lg'] in ('NBA', 'NHL', 'NFL', 'NCAA', 'MLB')), L[0] if L else None)
    miss = sorted((r for r in good if not ok(r)), key=lambda r: -float(r['win']))
    hit = sorted((r for r in good if ok(r) and r.get('vegas') not in (None, '') and float(r['win']) > float(r['vegas'])), key=lambda r: float(r['vegas']) - float(r['win']))
    cover, hero = big(miss), big(hit)
    T = {}
    for r in W:
        if r['lg'] in NAMES:
            for t in (r['away'], r['home']):
                T.setdefault((r['lg'], t), []).append(ok(r))
    team = lambda q: dict(t=q[0][1], lg=q[0][0], n=len(q[1]))
    ats = [r for r in W if r.get('ats') in ('✓', '✗')]
    aw = sum(r['ats'] == '✓' for r in ats)
    order = ['NFL', 'NCAA', 'NBA', 'NCAAB', 'NHL', 'MLB', 'CBASE']
    lgs = sorted({r['lg'] for r in W}, key=lambda l: order.index(l) if l in order else 99)
    return dict(a=a.isoformat(), end=end.isoformat(), all=rec(W), prev=rec(P),
                days=[dict(rec([r for r in W if r['date'] == (a + dt.timedelta(days=i)).isoformat()]), d=(a + dt.timedelta(days=i)).isoformat()) for i in range(7)],
                lg=[dict(rec([r for r in W if r['lg'] == l]), lg=LAB.get(l, l)) for l in lgs][:6],
                cover=cover and game(cover), hero=hero and game(hero), hit=[game(r) for r in hit if r is not hero][:4], miss=[game(r) for r in miss if r is not cover][:4],
                trust=[team(q) for q in sorted((q for q in T.items() if len(q[1]) > 1 and all(q[1])), key=lambda q: -len(q[1]))[:6]],
                fool=[team(q) for q in sorted((q for q in T.items() if len(q[1]) > 1 and not any(q[1])), key=lambda q: -len(q[1]))[:6]],
                ats=dict(w=aw, l=len(ats) - aw, p=round(1000 * aw / len(ats)) / 10 if ats else 0))


def main():
    H = load('history.json')['rows']
    out = build(H + nfl_repo({r['key'] for r in H}), TODAY.date())
    p = os.path.join(D, 'weekly.json')
    if not out:
        return print('weekly issue: no graded picks')
    try:
        old = json.load(open(p, encoding='utf-8'))
    except Exception:
        old = {}
    if {k: v for k, v in old.items() if k != 'updated'} == json.loads(json.dumps(out)):
        return print('weekly issue: no change')
    json.dump(dict(updated=TODAY.isoformat(timespec='seconds'), **out), open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f"weekly issue: {out['a']} to {out['end']}, {out['all']['w']}-{out['all']['l']}, spread {out['ats']['w']}-{out['ats']['l']}")


if __name__ == '__main__':
    main()
