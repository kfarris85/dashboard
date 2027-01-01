"""Market layer for the dashboard's picks (Dec 12 2026).

Every graded game says the betting market's win % is better calibrated than any of the models (see
data/model_eval.json, built by model_eval.py). So:
  * win  = the market's no-vig % moved toward the model only by the league's fitted, sample-shrunk weight (w_use)
  * pm   = the model's own % (kept so the card can show it)
  * mkt  = the market's % for the pick
  * best = ★ only when the model-vs-line gap clears a rule that has paid at the pick-time number (model_eval rules);
           value = {side, gap, status} says which spread side and the rule's status (only 'proven' rules give a ★ since Dec 23 2026)
  * bestOld = the model's old ★ (high-confidence winner), kept for the record

Pure functions; used by publish_data.py and the daily model wrappers. Test: python3 -I scripts/market_layer.py --test
"""
import os, re, sys, json, math

# Dec 23 2026 (the owner): one bar for every spread ★ - 150+ graded picks AND better than break-even with 95% confidence.
# Backtest: the old bar (40 picks, 53%) turned on for a no-skill model 76-79% of the time and its replayed college hoops
# ★ went 40-47; a bigger minimum alone (200 picks) still fired 41-46%; this bar fires 6-8%.
STAR_MIN_N, STAR_Z, BREAK_EVEN = 150, 1.645, 110 / 210


def clears_bar(w, l):
    n = w + l
    return n >= STAR_MIN_N and (w / n - BREAK_EVEN) / math.sqrt(BREAK_EVEN * (1 - BREAK_EVEN) / n) >= STAR_Z


CUTOVER = '2026-12-12'   # first day ★ means a value pick
NO_GAP = {'nhl', 'ufc', 'mlb', 'epl', 'mls'}   # soccer: a 3-way moneyline, no point spread   # their "line" is a puck/run line or a moneyline, not a point spread


def load_eval(data_dir):
    try:
        return json.load(open(os.path.join(data_dir, 'model_eval.json')))
    except Exception:
        return {'leagues': {}, 'rules': {}}


def _num(v):
    try:
        return float(str(v).replace('%', '').strip())
    except (TypeError, ValueError):
        return None


def anchor(pm, pv, w):
    """Blend two win % (0-100) in logit space with weight w on the model."""
    pm, pv = _num(pm), _num(pv)
    if pm is None:
        return None
    if pv is None or not (0 < pv < 100):
        return pm
    c = lambda p: min(max(p / 100, 0.01), 0.99)
    lg = lambda p: math.log(c(p) / (1 - c(p)))
    z = (1 - w) * lg(pv) + w * lg(pm)
    return round(100 / (1 + math.exp(-z)), 1)


def _same(a, b):
    a, b = str(a or '').strip().lower(), str(b or '').strip().lower()
    return bool(a) and bool(b) and (a == b or a.startswith(b) or b.startswith(a))


def home_margin_from_line(line, away, home):
    """'NY -4.5' -> the home team's expected margin by the market (here -4.5 if NY is away... i.e. away by 4.5)."""
    m = re.match(r'^\s*(.+?)\s+(PK|EVEN|PICK|[-+]?\d+(?:\.\d+)?)\s*$', str(line or ''), re.I)
    if not m:
        return None
    team, v = m.group(1), m.group(2)
    s = 0.0 if v.upper() in ('PK', 'EVEN', 'PICK') else float(v)
    # Dec 18 2026 audit: exact name first. 'LA' vs 'LAC' (Rams/Chargers) and 'SA' vs 'SAC' (Spurs/Kings) both
    # matched by prefix, so those games lost their model-vs-line gap.
    t = str(team).strip().lower()
    if t == str(home).strip().lower():
        return -s
    if t == str(away).strip().lower():
        return s
    if _same(team, home) and not _same(team, away):
        return -s
    if _same(team, away) and not _same(team, home):
        return s
    return None


def model_home_margin(g):
    p = g.get('proj')
    if isinstance(p, list) and len(p) == 2 and _num(p[0]) is not None and _num(p[1]) is not None:
        return _num(p[1]) - _num(p[0])
    return None


def side_team(spread_pick):
    m = re.match(r'^\s*(.+?)\s+[-+]?\d', str(spread_pick or '')) or re.match(r'^\s*(.+?)\s+(PK|EVEN)\s*$', str(spread_pick or ''), re.I)
    return m.group(1) if m else None


def gap_of(lg, g):
    """(gap in points, model side 'home'/'away') or (None, None)."""
    if lg in NO_GAP:
        return None, None
    mh, kh = model_home_margin(g), home_margin_from_line(g.get('line'), g.get('away'), g.get('home'))
    if mh is None or kh is None:
        return None, None
    return round(abs(mh - kh), 1), ('home' if mh > kh else 'away')


def apply(lg, games, ev):
    """Add pm / mkt / anchored win / ★ value to each game dict in place (safe to call twice)."""
    E = (ev.get('leagues') or {}).get(lg, {})
    w = float(E.get('w_use') or 0.0)
    rule = (ev.get('rules') or {}).get(lg)
    cal = E.get('cal') or {}
    b = float(cal.get('b') or 1.0) if cal.get('applied') else None
    for g in games:
        if 'pm' not in g:
            g['pm'] = g.get('win')
        # Dec 16 2026: the model's own % corrected by its track record (model_eval 'cal'); the raw % stays in pmRaw
        if b and 'pmRaw' not in g and _num(g.get('pm')) is not None and 0 < _num(g['pm']) < 100:
            raw = _num(g['pm'])
            g['pmRaw'] = raw
            g['pm'] = round(100 / (1 + math.exp(-b * math.log(raw / (100 - raw)))), 1)
            if _num(g.get('vegas')) is None:
                g['win'] = g['pm']
        if 'bestOld' not in g:
            g['bestOld'] = bool(g.get('best'))
        v = _num(g.get('vegas'))
        if v is not None and 0 < v < 100 and g.get('pm') is not None:
            g['mkt'] = v
            g['win'] = anchor(g['pm'], v, w)
            m3 = g.get('mkt3')
            if lg in SOCCER and m3 and _num(g.get('draw')) is not None:      # the draw moves with the win %, so home + draw + away stay at 100
                g.setdefault('drawPm', _num(g['draw'])); g['draw'] = round(m3[1] + w * (g['drawPm'] - m3[1]), 1)
        g['best'] = False
        g.pop('value', None); g.pop('gap', None)
        gap, side = gap_of(lg, g)
        if gap is None:
            continue
        g['gap'] = gap
        st = side_team(g.get('spreadPick'))
        if not (st and _same(st, g.get(side))):   # the sheet's spread pick must be the model's side vs the line
            continue
        # Dec 12 2026: a rule model_eval switched off (live ★ under break-even) gives no ★
        if rule and rule.get('status') == 'proven' and rule.get('gap_min') is not None and gap >= float(rule['gap_min']):
            g['best'] = True
            g['value'] = {'side': g['spreadPick'], 'gap': gap, 'status': 'proven', 'min': rule['gap_min']}
    return games


# Dec 24 2026 (the owner): when the model picks against the Vegas favorite, the pick is the favorite. Picks against Vegas went 121-134.
# From FOLLOW_START on; the model's files (data/<league>/picks, results, CLV) and the Season Tracker keep the model's own side, so it is still
# graded and tuned on what it said. Soccer joined Jan 1 2027 (the owner): there the favorite is the team with the better chance to win,
# draw aside (follow_soccer). UFC is left alone.
SOCCER, SOCCER_START = ('epl', 'mls'), '2027-01-01'
FOLLOW_START, FOLLOW = '2026-12-25', {'nfl', 'cfb', 'nba', 'cbb', 'nhl', 'mlb'}


def against(v):
    """True when the market gives this side under 50%"""
    v = _num(v)
    return v is not None and 0 < v and round(v) < 50


def swap(r, keys):
    """Turn a row around to the other team. False if its pick isn't one of the two teams."""
    if r.get('pick') not in (r.get('away'), r.get('home')) or r.get('away') == r.get('home'):
        return False
    r['modelPick'], r['followed'] = r['pick'], True
    r['pick'] = r['home'] if r['pick'] == r['away'] else r['away']
    for k in keys:
        if _num(r.get(k)) is not None:
            v = round(100 - _num(r[k]), 1); r[k] = int(v) if v == int(v) else v
    return True


def follow_soccer(games):
    """mkt3 / probs = [away, draw, home] %, the market's and the model's."""
    n = 0
    for g in games:
        m, p = g.get('mkt3'), g.get('probs')
        if g.get('followed') or str(g.get('date') or '') < SOCCER_START or not m or not p or g.get('pick') not in (g.get('away'), g.get('home')) or m[0] == m[2]:
            continue
        i = 0 if m[0] > m[2] else 2; fav = g['away'] if i == 0 else g['home']
        if g['pick'] == fav:
            continue
        g['modelPick'], g['modelWin'], g['followed'], g['pick'] = g['pick'], g.get('pm'), True, fav
        g['win'] = round(100 - g['win'] - g['draw'], 1); g['pm'], g['vegas'], g['mkt'], g['agrees'], g['bestOld'] = p[i], m[i], m[i], True, False; g.pop('pmRaw', None)
        g['conf'] = 'Draw likely' if g['draw'] > g['win'] else 'Strong' if g['win'] >= 60 else 'Lean' if g['win'] >= 45 else 'Toss-up'
        g['why'] = f"Vegas favors {fav}, so that's the pick. The model leaned {g['modelPick']}: {g.get('why') or ''}".strip(); n += 1
    return n


def follow(lg, games):
    """picks.json: after apply(). Returns how many picks moved to the favorite."""
    if lg in SOCCER:
        return follow_soccer(games)
    n = 0
    for g in games:
        if lg not in FOLLOW or g.get('followed') or str(g.get('date') or '') < FOLLOW_START or not against(g.get('vegas')):
            continue
        own = _num(g.get('pm')) if _num(g.get('pm')) is not None else _num(g.get('win'))
        if swap(g, ('win', 'pm', 'pmRaw', 'vegas', 'mkt')):
            g['modelWin'], g['agrees'], g['bestOld'] = own, True, False; g.pop('was', None); n += 1
            g['why'] = f"Vegas favors {g['pick']}, so that's the pick. The model leaned {g['modelPick']}: {g.get('why') or ''}".strip()
    return n


def follow_history(rows, names):
    """history.json: the same rule on graded games, so the record grades the pick that was shown."""
    n = 0
    for r in rows:
        if names.get(r.get('lg')) in FOLLOW and not r.get('followed') and str(r.get('date') or '') >= FOLLOW_START and against(r.get('vegas')) and r.get('result') in ('✓', '✗'):
            if swap(r, ('win', 'vegas')):
                r['result'], r['bestOld'] = ('✗' if r['result'] == '✓' else '✓'), False; n += 1
    return n


def shown(pick, away, home, win, vegas, date=''):
    """(team, win %, note) for phone messages"""
    if str(date or '9') < FOLLOW_START or not against(vegas) or _num(win) is None or pick not in (away, home):
        return pick, win, ''
    return (home if pick == away else away), f'{_num(vegas) * -1 + 100:.0f}', f' (Vegas favorite; model leaned {pick})'


def value_key(lg, g):
    """Season Tracker key where one exists, so history rows can be matched; otherwise league~date~away~home."""
    gid = str(g.get('id') or '').strip()
    if lg == 'cbb' and gid:
        return f'NCAAB|{gid}'
    if lg == 'nba' and gid:
        return f'NBA|{gid}'
    if lg == 'nhl' and gid:
        return f'NHL|{gid}'
    if lg == 'cfb':
        return f"NCAA|{g.get('date')}_{g.get('away')}_{g.get('home')}"
    return f"{lg.upper()}~{g.get('date')}~{g.get('away')}~{g.get('home')}"


def alt_key(lg, date, away, home):
    return f"{lg.upper()}~{date}~{away}~{home}"


def log_values(vlog, lg, games, today_iso, stamp):
    """First sighting of each ★ value pick (date today or later) is its pick-time record; never rewritten."""
    added = 0
    for g in games:
        if not g.get('best') or not g.get('date') or g['date'] < today_iso:
            continue
        k = value_key(lg, g)
        if k in vlog:
            continue
        vlog[k] = {'lg': lg, 'date': g['date'], 'away': g.get('away'), 'home': g.get('home'), 'side': g['value']['side'],
                   'gap': g['value']['gap'], 'status': g['value']['status'], 'win': g.get('win'), 'pm': g.get('pm'),
                   'first_seen': stamp}
        added += 1
    return added


if __name__ == '__main__' and '--test' in sys.argv:
    assert home_margin_from_line('NY -4.5', 'NY', 'CHA') == -4.5   # away NY favored by 4.5 -> home margin -4.5
    assert home_margin_from_line('CHA -3', 'NY', 'CHA') == 3.0
    assert home_margin_from_line('ISU PK', 'ISU', 'IOWA') == 0.0
    assert home_margin_from_line('Vikings -4.5', 'Vikings', 'Patriots') == -4.5
    g = {'away': 'CHI', 'home': 'ORL', 'proj': [104, 107], 'line': 'ORL -8.5', 'spreadPick': 'CHI +8.5', 'win': 70, 'vegas': 78}
    ev = {'leagues': {'nba': {'w_use': 0.0}}, 'rules': {'nba': {'gap_min': 5, 'status': 'proven'}}}
    apply('nba', [g], ev)
    assert home_margin_from_line('LA -6.5', 'LAC', 'LA') == 6.5 and home_margin_from_line('SAC -5', 'SA', 'SAC') == 5.0
    assert g['gap'] == 5.5 and g['best'] and g['value']['side'] == 'CHI +8.5' and g['win'] == 78.0 and g['pm'] == 70, g
    g2 = dict(g, spreadPick='ORL -8.5'); g2.pop('pm'); g2.pop('bestOld'); apply('nba', [g2], ev)
    assert not g2['best'], 'side mismatch must not get a star'
    assert anchor(60, 50, 0.5) > 50 and anchor(60, 50, 0) == 50.0
    for st in ('testing', 'off'):
        g3 = dict(g); apply('nba', [g3], {'leagues': {}, 'rules': {'nba': {'gap_min': 5, 'status': st}}})
        assert not g3['best'] and 'value' not in g3, f'a {st} rule must not give a star'
    assert not clears_bar(0, 0) and not clears_bar(100, 49) and not clears_bar(68, 70) and not clears_bar(80, 70)
    assert clears_bar(90, 60) and not clears_bar(110, 90) and clears_bar(120, 80)
    g = {'date': '2026-12-25', 'away': 'Rams', 'home': 'Seahawks', 'pick': 'Rams', 'win': 37.2, 'pm': 52, 'vegas': 37, 'mkt': 37.0, 'agrees': False, 'why': 'x'}
    assert follow('nfl', [g]) == 1 and (g['pick'], g['win'], g['pm'], g['vegas'], g['modelPick'], g['modelWin']) == ('Seahawks', 62.8, 48, 63, 'Rams', 52), g
    assert follow('nfl', [g]) == 0 and follow('epl', [dict(g, followed=False, vegas=40)]) == 0
    assert follow('nfl', [dict(date='2026-12-24', away='A', home='B', pick='A', win=40, vegas=40)]) == 0 and not against(50) and not against(None) and not against('')
    h = {'lg': 'NFL', 'date': '2026-12-25', 'away': 'LAR', 'home': 'SEA', 'pick': 'LAR', 'win': 52, 'vegas': 37, 'result': '✗'}
    assert follow_history([h], {'NFL': 'nfl'}) == 1 and h['pick'] == 'SEA' and h['result'] == '✓' and h['vegas'] == 63
    assert shown('Rams', 'Rams', 'Seahawks', 52, 37)[:2] == ('Seahawks', '63') and shown('Rams', 'Rams', 'Seahawks', 52, 60)[:2] == ('Rams', 52)
    s = {'date': '2027-01-02', 'away': 'HUL', 'home': 'SUN', 'pick': 'HUL', 'win': 37.2, 'draw': 33.0, 'probs': [37.2, 33.0, 29.8], 'mkt3': [24.2, 29.0, 46.7], 'vegas': 24.2, 'why': 'x'}
    t = dict(s, pick='SUN', win=29.8, vegas=46.7); u = dict(s, mkt3=None, vegas=None); o = dict(s, date='2026-12-30')
    apply('epl', [s, t, u, o], {}); assert follow('epl', [s, t, u, o]) == 1 and follow('epl', [s]) == 0
    assert (s['pick'], s['modelPick'], s['modelWin'], s['vegas'], s['pm'], s['draw']) == ('SUN', 'HUL', 37.2, 46.7, 29.8, 29.0) and abs(s['win'] - 46.7) < .2, s
    assert t['pick'] == 'SUN' and u['pick'] == o['pick'] == 'HUL' and u['draw'] == 33.0
    print('market_layer tests ok')
