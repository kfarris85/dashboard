"""Worth a bet (Dec 24 2026): would the picks have made money at the prices on Coinbase? Paper record only, nothing is ever bet.

    python3 -I scripts/bets.py <repo>       after kalshi_feed.py in Live Lines, every ~15 min
    python3 -I scripts/bets.py --test

A pregame pick counts when its win % beats the contract price plus the 2 cent fee by up to 8 points. Bigger gaps are nearly always news the
model hasn't seen or a dead quote, so they're left out. The first price that qualifies is logged and never changed. After the game,
return per $1 = (100 - cost) / cost on a win, -1 on a loss (cost = price + fee). Saves data/bets.json, shown on Best bets.
"""
import json, os, re, sys, urllib.request, datetime as dt
from zoneinfo import ZoneInfo

FEE, LO, HI = 2, 0, 8
CT, ET = ZoneInfo('America/Chicago'), ZoneInfo('America/New_York')
K2E = {'GSW': 'GS', 'SAS': 'SA', 'NOP': 'NO', 'NYK': 'NY', 'UTA': 'UTAH', 'WAS': 'WSH', 'LAK': 'LA', 'NJD': 'NJ', 'SJS': 'SJ', 'TBL': 'TB', 'KCC': 'KC', 'NOS': 'NO',
       'NEP': 'NE', 'GBP': 'GB', 'SFO': 'SF', 'TBB': 'TB', 'LVR': 'LV', 'JAC': 'JAX'}      # same table as app.js
HL = {'ncaab': 'cbb', 'ncaa': 'cfb', 'ncaaf': 'cfb'}
nrm = lambda s: re.sub(r'[^a-z0-9]', '', re.sub(r'\((fl|oh)\)|\*', '', str(s or '').lower()))
when = lambda s: dt.datetime.fromisoformat(str(s).replace('Z', '+00:00'))


def load(repo, f, d):
    try:
        return json.load(open(os.path.join(repo, 'data', f), encoding='utf-8'))
    except Exception:
        return d


def same(n, names):
    return bool(nrm(n)) and nrm(n) in {nrm(x) for x in names if x}


def kteam(k, names):      # app.js kTeamIs
    c = k.get('c') or ''; n = str(k.get('n') or '')
    if len(c) >= 2 and (same(c, names[:1]) or same(K2E.get(c), names[:1])):
        return True
    if same(n, names) or same(re.sub(r'\bSt\.\s*$', 'State', n), names):
        return True
    m = re.match(r'^(.*\S)\s+([A-Z])$', n)      # "Los Angeles L"
    return bool(m and any(nrm(x).startswith(nrm(m[1]) + m[2].lower()) for x in names if x))


def cost(games, away, home, d, side):
    for k in games:
        if k.get('d') != d:
            continue
        for a, h, ca, ch in ((k['a'], k['h'], k.get('ca'), k.get('ch')), (k['h'], k['a'], k.get('ch'), k.get('ca'))):
            if kteam(a, away) and kteam(h, home):
                return ch if side == 'home' else ca
    return None


def find(now, picks, lines, kal, have):
    out = []
    for lg, b in picks.items():
        K = (kal.get('games') or {}).get(lg) or []
        L = [(k.split('|')[1], g) for k, g in lines.items() if k.startswith(lg + '|') and g.get('state') == 'pre' and when(g['date']) > now] if K else []
        for p in (b or {}).get('games') or [] if K else []:
            if p.get('early'):      # the night-before price isn't the pick yet
                continue
            try:
                w = float(p['win'])
            except (KeyError, TypeError, ValueError):
                continue
            for i, g in L:
                an, hn = g.get('an') or [g['away']], g.get('hn') or [g['home']]; t = when(g['date'])
                if (str(p['id']) != i) if p.get('id') else not (same(p['away'], an) and same(p['home'], hn)):
                    continue
                if abs((t.astimezone(CT).date() - dt.date.fromisoformat(p['date'])).days) > 1:
                    continue
                side = 'home' if same(p['pick'], hn) else 'away' if same(p['pick'], an) else None
                c = cost(K, an, hn, t.astimezone(ET).date().isoformat(), side) if side else None; key = f'{lg}|{i}'
                if c is not None and key not in have and LO < w - c - FEE < HI:
                    out.append(dict(key=key, lg=lg, date=p['date'], start=g['date'], away=p['away'], home=p['home'], pick=p['pick'], win=w, price=c,
                                    edge=round(w - c - FEE, 1), logged=now.astimezone(CT).strftime('%Y-%m-%d %H:%M')))
                break
    return out


NFL = dict(ARI='Cardinals', ATL='Falcons', BAL='Ravens', BUF='Bills', CAR='Panthers', CHI='Bears', CIN='Bengals', CLE='Browns', DAL='Cowboys', DEN='Broncos', DET='Lions', GB='Packers', HOU='Texans', IND='Colts',
           JAX='Jaguars', KC='Chiefs', LV='Raiders', LAC='Chargers', LA='Rams', LAR='Rams', MIA='Dolphins', MIN='Vikings', NE='Patriots', NO='Saints', NYG='Giants', NYJ='Jets', PHI='Eagles', PIT='Steelers', SF='49ers',
           SEA='Seahawks', TB='Buccaneers', TEN='Titans', WAS='Commanders', WSH='Commanders')


def nfl(lg, n):
    """Jan 1 2027: picks.json names NFL teams by nickname, history.json by abbreviation, so NFL bets never settled."""
    return NFL.get(n, n) if lg == 'nfl' else n


def settle(bets, rows):
    R = {}
    for r in rows:
        if r.get('result') in ('✓', '✗'):
            l = str(r.get('lg') or '').lower(); R[(HL.get(l, l), r['date'], nfl(l, r['away']), nfl(l, r['home']))] = dict(r, pick=nfl(l, r['pick']))
    for b in bets:
        r = None if 'ret' in b else R.get((b['lg'], b['date'], b['away'], b['home']))
        if r:
            b['won'] = (r['result'] == '✓') == (r['pick'] == b['pick']); c = b['price'] + FEE
            b['ret'] = round((100 - c) / c if b['won'] else -1, 3); b['final'] = r.get('final')


def hockey(now):
    """lines.json has no NHL, so its start times come straight from ESPN"""
    out = {}
    for k in (0, 1):
        d = (now.astimezone(CT) + dt.timedelta(days=k)).strftime('%Y%m%d')
        try:
            r = urllib.request.Request(f'https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates={d}', headers={'User-Agent': 'Mozilla/5.0'})
            for e in json.loads(urllib.request.urlopen(r, timeout=20).read()).get('events') or []:
                T = {c['homeAway']: [c['team'].get(x) for x in ('abbreviation', 'displayName', 'shortDisplayName', 'name', 'location')] for c in e['competitions'][0]['competitors']}
                out[f"nhl|{e['id']}"] = dict(away=T['away'][0], home=T['home'][0], an=T['away'], hn=T['home'], date=e['date'], state=e['status']['type']['state'])
        except Exception as x:
            print('nhl schedule:', repr(x)[:120])
    return out


def main(repo):
    now = dt.datetime.now(dt.timezone.utc); J = load(repo, 'bets.json', {}); B = J.get('bets') or []; kal = load(repo, 'kalshi.json', {}); before = json.dumps(B)
    if kal.get('updated') and now - when(kal['updated']) < dt.timedelta(minutes=90):
        B += find(now, load(repo, 'picks.json', {}).get('leagues') or {}, dict(load(repo, 'lines.json', {}).get('games') or {}, **hockey(now)), kal, {b['key'] for b in B})
    settle(B, load(repo, 'history.json', {}).get('rows') or [])
    if json.dumps(B) == before and J:
        return print('bets: no change')
    d = [b for b in B if 'ret' in b]; s = dict(n=len(d), w=sum(b['won'] for b in d), ret=round(sum(b['ret'] for b in d), 2))
    json.dump(dict(updated=now.isoformat(timespec='seconds'), since=J.get('since') or now.astimezone(CT).date().isoformat(), fee=FEE, lo=LO, hi=HI, sum=s, bets=B),
              open(os.path.join(repo, 'data', 'bets.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('bets:', len(B), 'logged', s)


def test():
    now = when('2026-12-24T20:00Z'); g = lambda i, a, h, t='2026-12-25T00:15Z', st='pre': {f'nfl|{i}': dict(away=a[0], home=h[0], an=a, hn=h, date=t, state=st)}
    HOU, PHI, LA, SEA = ['HOU', 'Houston Texans', 'Texans', 'Houston'], ['PHI', 'Philadelphia Eagles', 'Eagles', 'Philadelphia'], ['LAR', 'Los Angeles Rams', 'Rams', 'Los Angeles'], ['SEA', 'Seattle Seahawks', 'Seahawks', 'Seattle']
    P = lambda w, a='Texans', h='Eagles', k='Texans': {'nfl': {'games': [dict(date='2026-12-24', away=a, home=h, pick=k, win=w)]}}
    K = {'games': {'nfl': [dict(d='2026-12-24', a=dict(c='HOU', n='Houston'), h=dict(c='PHI', n='Philadelphia'), ca=70, ch=31), dict(d='2026-12-24', a=dict(c='LA', n='Los Angeles R'), h=dict(c='SEA', n='Seattle'), ca=45, ch=56)]}}
    G = g(1, HOU, PHI)
    b = find(now, P(75), G, K, set()); assert len(b) == 1 and b[0]['price'] == 70 and b[0]['edge'] == 3, b
    assert not find(now, P(72), G, K, set()) and not find(now, P(81), G, K, set()) and not find(now, P(75), G, K, {'nfl|1'})
    assert not find(now, P(75), g(1, HOU, PHI, st='in'), K, set()) and not find(when('2026-12-25T00:20Z'), P(75), G, K, set())
    r = find(now, P(50, 'Rams', 'Seahawks', 'Rams'), g(2, LA, SEA), K, set()); assert r and r[0]['price'] == 45, r
    settle(b, [dict(lg='NFL', date='2026-12-24', away='HOU', home='PHI', pick='PHI', result='✗')]); assert b[0]['won'] and b[0]['ret'] == .389, b
    settle(r, [dict(lg='NFL', date='2026-12-24', away='Rams', home='Seahawks', pick='Seahawks', result='✓')]); assert r[0]['ret'] == -1
    print('bets tests ok')


if __name__ == '__main__':
    test() if '--test' in sys.argv else main(os.path.abspath(sys.argv[1]))
