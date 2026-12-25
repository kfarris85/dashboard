"""Kalshi game prices for the dashboard cards (Dec 5, 2026). Display only: the models, picks and ★ rules still use Vegas.

    python3 -I scripts/kalshi_feed.py <repo dir>      -> data/kalshi.json

Public, no-auth API (https://api.elections.kalshi.com/trade-api/v2). For each league: the game-winner series
(one market per team, plus a Tie market in soccer), and where Kalshi lists them the spread ladder
("TEAM wins by over X.5") and the total ladder ("Over X.5").
  price  = mid of bid/ask when both are quoted and the quote is no wider than 20c, else last trade if > 0, else none
  ca/ch  = cost of one Yes contract on the away / home team in cents (Dec 23 2026: the owner bets these through Coinbase)
  win %  = the team prices normalized to 100 (soccer: home / draw / away)
  line   = the "wins by over X.5" market priced closest to 50c (only if 35-65c) -> "TEAM -X.5"
  total  = the "Over X.5" market priced closest to 50c (only if 35-65c)
Ticker format (verified Dec 5, 2026): KXNBAGAME-26DEC05BOSDET-BOS, event title "Boston vs Detroit" = away vs home.
A failure in one league never stops the others; the file keeps the last good prices for a league that failed.
"""
import sys, os, json, time, re, urllib.request, urllib.error
from datetime import datetime, timezone

REPO = os.path.abspath(sys.argv[1])
API = 'https://api.elections.kalshi.com/trade-api/v2'
SERIES = {'nba': 'KXNBA', 'nfl': 'KXNFL', 'nhl': 'KXNHL', 'mlb': 'KXMLB', 'cfb': 'KXNCAAF', 'cbb': 'KXNCAAMB',
          'epl': 'KXEPL', 'mls': 'KXMLS'}
MON = {m: i + 1 for i, m in enumerate(['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'])}


def get(path, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(API + path, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json'})
            return json.load(urllib.request.urlopen(req, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return {}
            if k < tries - 1:
                time.sleep(2 * (k + 1)); continue
            raise
        except Exception:
            if k < tries - 1:
                time.sleep(2 * (k + 1)); continue
            raise


def events(series):
    out, cur = [], ''
    for _ in range(15):
        d = get(f'/events?series_ticker={series}&status=open&with_nested_markets=true&limit=200' + (f'&cursor={cur}' if cur else ''))
        out += d.get('events', []) or []
        cur = d.get('cursor')
        if not cur:
            break
        time.sleep(0.2)
    return out


def f(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def price(m):
    b, a = f(m.get('yes_bid_dollars', m.get('yes_bid'))), f(m.get('yes_ask_dollars', m.get('yes_ask')))
    if b is not None and b > 1: b /= 100
    if a is not None and a > 1: a /= 100
    last = f(m.get('last_price_dollars', m.get('last_price')))
    if last is not None and last > 1: last /= 100
    if b and a and 0 < b and a < 1 and a - b <= 0.20:
        return (a + b) / 2
    return last if last and last > 0 else None


def ask_cents(m):
    """The price you'd pay for Yes, in cents. None when nobody is offering or the quote is over 10c wide (not a real price)."""
    b, a = f(m.get('yes_bid_dollars', m.get('yes_bid'))), f(m.get('yes_ask_dollars', m.get('yes_ask')))
    if b is not None and b > 1: b /= 100
    if a is not None and a > 1: a /= 100
    if not a or a >= 1 or not b or a - b > 0.10:
        return None
    return round(100 * a, 1)


def key(ticker):
    """KXNBAGAME-26DEC05BOSDET -> ('2026-12-05', 'BOSDET')"""
    m = re.match(r'^[A-Z0-9]+-(\d\d)([A-Z]{3})(\d\d)([A-Z0-9]+)$', ticker or '')
    if not m:
        return None, None
    return f'20{m.group(1)}-{MON[m.group(2)]:02d}-{m.group(3)}', m.group(4)


def ladder_pick(markets, label_re):
    best = None
    for m in markets:
        p = price(m); x = f(m.get('floor_strike'))
        if p is None or x is None or not (0.35 <= p <= 0.65):
            continue
        if best is None or abs(p - 0.5) < abs(best[0] - 0.5):
            best = (p, x, m)
    return best


def league(lg, pre):
    games = {}
    for e in events(pre + 'GAME'):
        d, pair = key(e.get('event_ticker'))
        if not d:
            continue
        title = e.get('title') or ''
        away_n, _, home_n = title.partition(' vs ')
        ms = e.get('markets') or []
        teams = {}
        draw = None
        for m in ms:
            code = (m.get('ticker') or '').rsplit('-', 1)[-1]
            nm = m.get('yes_sub_title') or ''
            p = price(m)
            if code in ('TIE', 'DRAW') or nm.lower() in ('tie', 'draw'):
                draw = p; continue
            teams[nm] = (code, p, ask_cents(m))
        if len(teams) != 2 or not away_n or not home_n:
            continue
        a = teams.get(away_n.strip()); h = teams.get(home_n.strip())
        if not a or not h:      # title names didn't line up with the markets: fall back to ticker order
            (n1, v1), (n2, v2) = teams.items()
            if pair.startswith(v1[0]):
                away_n, a, home_n, h = n1, v1, n2, v2
            else:
                away_n, a, home_n, h = n2, v2, n1, v1
        raw = [x for x in (a[1], h[1], draw) if x is not None]
        g = {'d': d, 'a': {'c': a[0], 'n': away_n.strip()}, 'h': {'c': h[0], 'n': home_n.strip()}}
        if a[1] is not None and h[1] is not None:
            s = a[1] + h[1] + (draw or 0)
            g['pa'], g['ph'] = round(100 * a[1] / s, 1), round(100 * h[1] / s, 1)
            if draw is not None:
                g['pd'] = round(100 * draw / s, 1)
        elif a[1] is not None or h[1] is not None:
            if draw is None:
                x = a[1] if a[1] is not None else 1 - h[1]
                g['pa'], g['ph'] = round(100 * x, 1), round(100 * (1 - x), 1)
        for k, t in (('ca', a), ('ch', h)):      # what a Yes contract on that team costs right now, in cents
            if t[2] is not None:
                g[k] = t[2]
        if raw:
            games[pair + '|' + d] = g
    for kind in ('SPREAD', 'TOTAL'):
        try:
            evs = events(pre + kind)
        except Exception as x:
            print(f'{lg} {kind}: {x}', flush=True); continue
        for e in evs:
            d, pair = key(e.get('event_ticker'))
            g = games.get(f'{pair}|{d}')
            if not g:
                continue
            b = ladder_pick(e.get('markets') or [], None)
            if not b:
                continue
            p, x, m = b
            if kind == 'TOTAL':
                g['tot'] = {'x': x, 'p': round(100 * p, 1)}
            else:
                code = re.sub(r'\d+$', '', (m.get('ticker') or '').rsplit('-', 1)[-1])
                nm = (m.get('yes_sub_title') or '').split(' wins by')[0]
                g['sp'] = {'c': code, 'n': nm, 'x': x, 'p': round(100 * p, 1)}
        time.sleep(0.2)
    return list(games.values())


def main():
    path = os.path.join(REPO, 'data', 'kalshi.json')
    try:
        old = json.load(open(path))
    except Exception:
        old = {'games': {}}
    out = {'updated': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'source': 'Kalshi public API', 'games': {}}
    for lg, pre in SERIES.items():
        try:
            out['games'][lg] = league(lg, pre)
            print(f"{lg}: {len(out['games'][lg])} games", flush=True)
        except Exception as x:
            out['games'][lg] = old.get('games', {}).get(lg, [])
            print(f'{lg}: FAILED ({x}) - kept the last prices', flush=True)
        time.sleep(0.3)
    if old.get('games') == out['games']:
        return print('kalshi.json: unchanged')
    json.dump(out, open(path, 'w'), separators=(',', ':'), ensure_ascii=False)


if __name__ == '__main__':
    main()
