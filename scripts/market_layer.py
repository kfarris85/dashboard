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

# Dec 23 2026 (Kyle): one bar for every spread ★ - 150+ graded picks AND better than break-even with 95% confidence.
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
    print('market_layer tests ok')
