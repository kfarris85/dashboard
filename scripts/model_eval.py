"""Model vs market scorecard (Dec 12 2026). Answers, per league and from graded games only:
  1. Are the model's win % better than the betting market's?  (log loss / Brier, model vs the no-vig market %)
  2. How much of the model belongs in a blend with the market?  (logit blend weight w, bootstrap 90% CI)
  3. Does the model beat the spread at the number it saw?  (ATS vs the 52.38% break-even at -110, z-score)
  4. Does the line move toward the model after the pick?  (CLV: beat / lost / flat, z-score)
  5. Where (if anywhere) has a model-vs-line gap paid?  -> the rule the dashboard uses for the ★ value pick.

Writes data/model_eval.json. Run by the Dashboard Data Publish workflow before publish_data.py, which reads it to
anchor every game's win % to the market and to decide which picks get ★.

    python3 -I scripts/model_eval.py <repo dir>
"""
import sys, os, re, json, csv, glob, math, random
from datetime import datetime
from zoneinfo import ZoneInfo
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from market_layer import anchor

REPO = sys.argv[1] if len(sys.argv) > 1 else '.'
DATA = os.path.join(REPO, 'data')
BE = 110 / 210           # break-even win rate at -110
RNG = random.Random(12)  # fixed seed: the same data always gives the same file
LGS = ['NFL', 'NCAA', 'NBA', 'NCAAB', 'MLB', 'NHL', 'UFC', 'EPL', 'MLS']
DASH = {'NFL': 'nfl', 'NCAA': 'cfb', 'NBA': 'nba', 'NCAAB': 'cbb', 'MLB': 'mlb', 'CBASE': 'cbase', 'NHL': 'nhl', 'UFC': 'ufc', 'EPL': 'epl', 'MLS': 'mls'}
# A gap rule earns a ★ only with this much evidence at the pick-time number (graded, pushes out):
# Dec 23 2026 (the owner): no more 'testing' ★. A rule needs 150+ graded games and 95% confidence before it stars anything
# (was 40 games at 53%). Same bar as market_layer.STAR_MIN_N / STAR_Z, which the night-before line alerts use too.
RULE_MIN_N, RULE_MIN_MOVED = 150, 0.55
PROVEN_N, PROVEN_Z = 150, 1.645          # one-sided 95% vs break-even
# Auto-demote: a rule that stars picks is graded from the day it turned on ('since'). Once DEMOTE_N games at its gap are
# graded after that day and they're under break-even, it's switched off (no ★) until that record climbs to REVIVE_ATS.
# Dec 23 2026: the record comes from the pick-time line log, not the published ★, so it keeps moving while the ★ is off.
DEMOTE_N, REVIVE_ATS = 50, 0.535
try:
    OLD_RULES = (json.load(open(os.path.join(DATA, 'model_eval.json'))).get('rules') or {})
except Exception:
    OLD_RULES = {}
GAP_STEPS = [2, 3, 4, 5, 7, 10]
# Past seasons (Dec 12 2026): the Drive models' walk-forward backtests vs closing lines, in data/backtests.json.
# A rule only counts as proven if its live record AND live + past-season record clear break-even with confidence.
try:
    BT = json.load(open(os.path.join(DATA, 'backtests.json')))
except Exception:
    BT = {}
_op = (BT.get('cfb') or {}).get('opener') or {'min': 7, 'w': 174, 'l': 130, 'line': 'opening line (Sunday run)', 'source': 'NCAA evaluate.py walk-forward 2023-26, Oct 25 2026'}
CFB_OPENER = {'gap_min': _op['min'], 'w': _op['w'], 'l': _op['l'], 'where': _op['line'] + '; ~50% at the close', 'source': _op['source']}


def clip(p):
    return min(max(p, 0.01), 0.99)


def logit(p):
    p = clip(p)
    return math.log(p / (1 - p))


def loss(ps, ys):
    return -sum(y * math.log(clip(p)) + (1 - y) * math.log(1 - clip(p)) for p, y in zip(ps, ys)) / len(ys)


def brier(ps, ys):
    return sum((p - y) ** 2 for p, y in zip(ps, ys)) / len(ys)


# ---- Dec 16 2026: self-correcting win % ----
# Once a league has CAL_MIN graded picks, the model's own win % is re-scaled so it says what it actually wins:
# logit(p_cal) = b * logit(p). One number per league; b < 1 pulls an overconfident model toward 50%, b > 1 pushes an
# underconfident one out. It never flips a pick (b stays positive). It's only switched on if it beats the raw % on the
# newest 30% of picks when fit on the older 70% (so it isn't graded on the games it learned from), then refit on all.
CAL_MIN, CAL_LO, CAL_HI = 300, 0.5, 1.2


def temper(p, b):
    return 1 / (1 + math.exp(-b * logit(p)))


def fit_temp(X):
    ys = [x['y'] for x in X]
    best = None
    for k in range(int(CAL_LO * 200), int(CAL_HI * 200) + 1):
        b = k / 200
        v = loss([temper(x['pm'], b) for x in X], ys)
        if best is None or v < best[1]:
            best = (b, v)
    return best[0]


def shown(lg, w):
    """Jan 1 2027: the record printed on the game cards: how often teams the site gives this win % have won this season (the % as shown:
    market_layer.anchor, the model blended with Vegas, at today's weight). 'cal' bands grade the model's own %, a different number. Every graded game
    counts under today's rule: where an early pick went against Vegas, the favorite is the team counted, since that's the side the site shows now.
    Leaving those games out made the 50s look better than they are (NFL 22 of 26 instead of 27 of 39). Ties don't count. No soccer (three-way odds)."""
    k, B = {'cfb': 'NCAA', 'cbb': 'NCAAB'}.get(lg, lg.upper()), {}
    R = [r for r in H if r['lg'] == k and r.get('result') in ('✓', '✗') and r.get('win') not in (None, '') and r.get('vegas') not in (None, '')]
    last = max((r.get('date') or '', r.get('season')) for r in R)[1] if R else None
    for r in R:
        sc = re.findall(r' (\d+)(?=–|$)', str(r.get('final') or ''))
        if r.get('season') != last or (len(sc) == 2 and sc[0] == sc[1]):
            continue
        p, won = anchor(r['win'], r['vegas'], w), r['result'] == '✓'
        if p < 50:
            p, won = 100 - p, not won
        b = B.setdefault(min(int(p + .5) // 10 * 10, 90), [0, 0]); b[0] += won; b[1] += 1
    return [{'b': b, 'w': B[b][0], 'n': B[b][1]} for b in sorted(B)]


def calibrate(X):
    X = sorted(X, key=lambda x: x['date'])
    out = {'n': len(X), 'min_n': CAL_MIN, 'b': 1.0, 'applied': False}
    bands = []
    for lo, hi in ((0.5, 0.6), (0.6, 0.7), (0.7, 0.8), (0.8, 0.9), (0.9, 1.01)):
        B = [x for x in X if lo <= max(x['pm'], 1 - x['pm']) < hi]
        if B:
            bands.append({'band': f'{int(lo * 100)}-{min(int(hi * 100), 100)}', 'n': len(B),
                          'said': round(100 * sum(max(x['pm'], 1 - x['pm']) for x in B) / len(B), 1),
                          'won': round(100 * sum((x['y'] == 1) == (x['pm'] >= 0.5) for x in B) / len(B), 1)})
    out['bands'] = bands
    if len(X) < CAL_MIN:
        out['why'] = f'needs {CAL_MIN} graded picks, has {len(X)}'
        return out
    cut = int(len(X) * 0.7)
    tr, te = X[:cut], X[cut:]
    bt = fit_temp(tr)
    ys = [x['y'] for x in te]
    raw, cal = loss([x['pm'] for x in te], ys), loss([temper(x['pm'], bt) for x in te], ys)
    out.update(holdout_n=len(te), holdout_b=bt, holdout_ll_raw=round(raw, 4), holdout_ll_cal=round(cal, 4))
    if cal < raw - 1e-4:
        out.update(b=fit_temp(X), applied=True, why='beats the raw % on the newest 30% of picks')
    else:
        out['why'] = 'the raw % already did as well on the newest 30% of picks'
    return out


def blend(X):
    """Weight on the model in logit space that predicts best: p = s((1-w) logit(market) + w logit(model))."""
    best = None
    for k in range(-10, 21):
        w = k / 20
        ps = [1 / (1 + math.exp(-((1 - w) * logit(x['pv']) + w * logit(x['pm'])))) for x in X]
        v = loss(ps, [x['y'] for x in X])
        if best is None or v < best[1]:
            best = (w, v)
    return best[0]


def ats_stats(w, l):
    n = w + l
    if not n:
        return None
    p = w / n
    return {'w': w, 'l': l, 'pct': round(100 * p, 1), 'z': round((p - BE) / math.sqrt(BE * (1 - BE) / n), 2)}


def clv_stats(beat, lost, flat, pts):
    m = beat + lost
    return {'n': beat + lost + flat, 'beat': beat, 'lost': lost, 'flat': flat,
            'beat_pct': round(100 * beat / m, 1) if m else None,
            'z': round((beat - m / 2) / math.sqrt(m / 4), 2) if m else None,
            'avg_pts': round(sum(pts) / len(pts), 2) if pts else None}


def zone_roi(X, vig=0.045):
    """Flat 1u on the pick at the market's fair odds less a typical vig."""
    if not X:
        return None
    t = sum(((1 - x['pv']) / x['pv'] * (1 - vig)) if x['y'] else -1 for x in X)
    w = sum(x['y'] for x in X)
    return {'w': w, 'l': len(X) - w, 'roi': round(100 * t / len(X), 1)}


# ---------- load graded games ----------
TOT_START = '2026-12-12'   # leans before this came from the old totals formulas (switched off Dec 11)
rows = []
H = json.load(open(os.path.join(DATA, 'history.json')))['rows']
for r in H:
    if r.get('followed'):   # Dec 24 2026: the record grades the Vegas favorite here; the scorecard still grades what the model said
        r = dict(r, win=100 - float(r['win']), vegas=100 - float(r['vegas']), result='✗' if r['result'] == '✓' else '✓')
    if r.get('result') not in ('✓', '✗') or r.get('win') in (None, '') or r.get('vegas') in (None, ''):
        continue
    if r['lg'] == 'NHL':   # Dec 18 2026 audit: NHL comes from data/nhl/results below; reading it here too counted every game twice
        continue
    rows.append(dict(lg=r['lg'], date=r['date'], pm=float(r['win']) / 100, pv=float(r['vegas']) / 100,
                     y=1 if r['result'] == '✓' else 0, best=bool(r.get('bestOld', r.get('best'))),
                     ats=r.get('ats'), clv=r.get('clv'), beat=r.get('beat'),
                     ou=r.get('ou') if r.get('lean') and r['date'] >= TOT_START else None))
for f in sorted(glob.glob(os.path.join(DATA, 'nhl', 'results', '*.csv'))):
    for r in csv.DictReader(open(f, encoding='utf-8')):
        if r.get('Result') in ('✓', '✗') and r.get('Vegas %') and r.get('Win %'):
            rows.append(dict(lg='NHL', date=r['Date'], pm=float(r['Win %']) / 100, pv=float(r['Vegas %']) / 100,
                             y=1 if r['Result'] == '✓' else 0, best=bool((r.get('Best Pick') or '').strip()),
                             ats=None, clv=None, beat=None, ou=r.get('O/U Result')))   # over/under since Dec 27 2026; puck-line ATS is a different bet (usually the other team)
for lg_, d_ in (('EPL', 'epl'), ('MLS', 'mls')):   # Dec 16 2026: soccer picks = the more likely winner; a draw grades ✗
    for f in sorted(glob.glob(os.path.join(DATA, 'soccer', d_, 'results', '*.csv'))):
        for r in csv.DictReader(open(f, encoding='utf-8')):
            if r.get('Result') in ('✓', '✗') and r.get('Vegas %') and r.get('Win %'):
                rows.append(dict(lg=lg_, date=r['Date'], pm=float(r['Win %']) / 100, pv=float(r['Vegas %']) / 100,
                                 y=1 if r['Result'] == '✓' else 0, best=False, ats=None, clv=None, beat=None))
try:
    for r in json.load(open(os.path.join(DATA, 'ufc_history.json')))['rows']:
        if r.get('result') in ('✓', '✗') and r.get('vegas') not in (None, ''):
            pm = r.get('pm') if r.get('pm') not in (None, '') else r['win']   # stats model alone (Dec 12: 'win' is blended with the line)
            rows.append(dict(lg='UFC', date=r['date'], pm=float(pm) / 100, pv=float(r['vegas']) / 100,
                             y=1 if r['result'] == '✓' else 0, best=bool(r.get('best')), ats=None, clv=None, beat=None))
except Exception:
    pass

# model-vs-line gaps at pick time (the CLV logs carry the model's edge in points and the side's result at that number)
gaps = {'NCAAB': [], 'NBA': []}
for lg, d in (('NCAAB', 'cbb'), ('NBA', 'nba')):
    for f in sorted(glob.glob(os.path.join(DATA, d, 'clv', 'results_*.csv'))):
        for r in csv.DictReader(open(f, encoding='utf-8')):
            try:
                gaps[lg].append(dict(date=r.get('game_date', ''), gap=float(r['model_edge']), res=r.get('side_result', ''), beat=r.get('beat_close', ''),
                                     clv=float(r['clv_pts']) if r.get('clv_pts') not in ('', None) else None))
            except (ValueError, KeyError):
                pass

# Dec 12 2026: earlier-line logs graded the same way - NBA ~10 AM (clv_am), college hoops the night before (clv_eve).
early = {}
for lg, d, sub, label in (('cbb', 'cbb', 'clv_eve', 'night before (~8:40 PM)'), ('nba', 'nba', 'clv_am', 'morning (~10 AM)')):
    R = []
    for f in sorted(glob.glob(os.path.join(DATA, d, sub, 'results_*.csv'))):
        for r in csv.DictReader(open(f, encoding='utf-8')):
            try:
                R.append(dict(gap=float(r['model_edge']), res=r.get('side_result', ''), beat=r.get('beat_close', ''),
                              clv=float(r['clv_pts']) if r.get('clv_pts') not in ('', None) else None))
            except (ValueError, KeyError):
                pass
    if R:
        early[lg] = {'line': label, 'n': len(R),
                     'ats': ats_stats(sum(x['res'] == '✓' for x in R), sum(x['res'] == '✗' for x in R)),
                     'clv': clv_stats(sum(x['beat'] == '✓' for x in R), sum(x['beat'] == '✗' for x in R),
                                      sum(x['beat'] not in ('✓', '✗') for x in R), [x['clv'] for x in R if x['clv'] is not None]),
                     'by_gap': {str(t): ats_stats(sum(x['res'] == '✓' for x in R if x['gap'] >= t), sum(x['res'] == '✗' for x in R if x['gap'] >= t))
                                for t in GAP_STEPS}}

out = {'updated': datetime.now(ZoneInfo('America/Chicago')).isoformat(timespec='seconds'), 'break_even': round(100 * BE, 2),
       'how': 'Graded games only. Market = the no-vig Vegas % for the pick at pick time. Blend w = weight on the model '
              'that predicts best when mixed with the market (0 = market alone is best). ATS z > 1.645 = better than '
              'break-even with 95% confidence. A gap rule gives a ★ only with n >= 150, ATS z >= 1.645 and the line moving '
              'toward the model 55%+ of the time; with past seasons added it must still clear z >= 1.645.',
       'leagues': {}, 'rules': {}}

for lg in LGS:
    X = [x for x in rows if x['lg'] == lg]
    if not X:
        continue
    ys = [x['y'] for x in X]
    e = {'n': len(X), 'acc_model': round(100 * sum(ys) / len(ys), 1),
         'acc_market': round(100 * sum((x['pv'] >= 0.5) == (x['y'] == 1) for x in X) / len(X), 1),
         'logloss_model': round(loss([x['pm'] for x in X], ys), 4), 'logloss_market': round(loss([x['pv'] for x in X], ys), 4),
         'brier_model': round(brier([x['pm'] for x in X], ys), 4), 'brier_market': round(brier([x['pv'] for x in X], ys), 4)}
    e['cal'] = calibrate(X)
    if e['cal']['applied']:   # the blend with the market is fit on the corrected % the dashboard will use
        b = e['cal']['b']
        X = [dict(x, pm=temper(x['pm'], b)) for x in X]
        e['logloss_model_cal'] = round(loss([x['pm'] for x in X], ys), 4)
    w = blend(X)
    ws = sorted(blend([RNG.choice(X) for _ in X]) for _ in range(120)) if len(X) >= 40 else []
    e['blend_w'] = w
    e['blend_ci90'] = [ws[int(0.05 * len(ws))], ws[int(0.95 * len(ws)) - 1]] if ws else None
    # weight actually used on the dashboard: the fitted weight, kept in [0, 1] and shrunk toward the market by sample
    # size (300 graded games = half way), so a small sample can't hand the model a big say
    e['w_use'] = round(min(max(w, 0.0), 1.0) * len(X) / (len(X) + 300), 3)
    a = ats_stats(sum(x['ats'] in ('✓', 'W') for x in X), sum(x['ats'] in ('✗', 'L') for x in X))
    if a:
        e['ats'] = a
    c = [x for x in X if x['clv'] not in (None, '')]
    if c:
        e['clv'] = clv_stats(sum(x['beat'] == '✓' for x in c), sum(x['beat'] == '✗' for x in c),
                             sum(x['beat'] not in ('✓', '✗') for x in c), [float(x['clv']) for x in c])
    t = [x for x in X if x.get('ou') in ('✓', '✗')]   # total leans from the pace model (CBB, testing since Dec 12)
    if t:
        e['totals'] = dict(ats_stats(sum(x['ou'] == '✓' for x in t), sum(x['ou'] == '✗' for x in t)), since=TOT_START if lg != 'NHL' else min(x['date'] for x in t))
    sh = shown(lg, e['w_use'])
    if sh:
        e['shown'] = sh
    e['zones'] = {'favorite_80': zone_roi([x for x in X if x['pm'] >= 0.8 and x['pv'] >= x['pm'] - 0.10]),
                  'dog_40_50': zone_roi([x for x in X if 0.40 <= x['pv'] < 0.50]),
                  'disagrees': zone_roi([x for x in X if x['pv'] < 0.50])}
    # model-vs-line gap buckets and the ★ rule
    G = gaps.get(lg) or []
    if G:
        e['gap_buckets'] = []
        for lo, hi in ((0, 2), (2, 4), (4, 7), (7, 99)):
            B = [g for g in G if lo <= g['gap'] < hi]
            e['gap_buckets'].append({'gap': f'{lo}-{hi if hi < 99 else "+"}', 'n': len(B),
                                     'ats': ats_stats(sum(g['res'] == '✓' for g in B), sum(g['res'] == '✗' for g in B)),
                                     'clv': clv_stats(sum(g['beat'] == '✓' for g in B), sum(g['beat'] == '✗' for g in B),
                                                      sum(g['beat'] not in ('✓', '✗') for g in B),
                                                      [g['clv'] for g in B if g['clv'] is not None])})
        def gap_rec(t, since=''):   # W, L, line moved toward, line moved away for picks t+ pts off the line after a date
            B = [g for g in G if g['gap'] >= t and g['date'] > since]
            return (sum(g['res'] == '✓' for g in B), sum(g['res'] == '✗' for g in B),
                    sum(g['beat'] == '✓' for g in B), sum(g['beat'] == '✗' for g in B))
        rule, prev = None, OLD_RULES.get(DASH[lg]) or {}
        if not prev.get('since'):   # rules from before Dec 23 2026 were 'testing' rules: they start over under the new bar
            prev = {}
        for t in ([prev['gap_min']] if prev else GAP_STEPS):   # a rule that's on (or demoted) keeps its gap
            wv, lv, bt, ls = gap_rec(t)
            if wv + lv < RULE_MIN_N:
                break
            s = ats_stats(wv, lv)
            moved = bt / (bt + ls) if bt + ls else 0
            new = {'league': DASH[lg], 'gap_min': t, 'ats': s, 'moved_toward_pct': round(100 * moved, 1), 'status': 'proven',
                   'since': prev.get('since') or datetime.now(ZoneInfo('America/Chicago')).date().isoformat(),
                   'basis': f'{wv + lv} graded games at the pick-time line since the CLV log began'}
            pg = (BT.get(DASH[lg]) or {}).get('gap')
            if pg and isinstance(pg.get('min'), (int, float)) and pg['min'] <= t:   # closest past-season evidence
                new['past'] = dict(ats_stats(pg['w'], pg['l']), gap_min=pg['min'], line=BT[DASH[lg]].get('line'))
                new['with_past'] = ats_stats(wv + pg['w'], lv + pg['l'])
            ok = (s['z'] >= PROVEN_Z and moved >= RULE_MIN_MOVED
                  and new.get('with_past', s)['z'] >= PROVEN_Z)
            if ok or prev.get('status') == 'off':
                rule = new
                break
        if rule:
            lw, ll, _, _ = gap_rec(rule['gap_min'], rule['since'])
            was_off = prev.get('status') == 'off'
            if lw + ll:
                rule['live'] = ats_stats(lw, ll)
            # a demoted rule stays off until its record since it turned on is back up AND it still clears the full bar
            if (lw + ll >= DEMOTE_N and lw / (lw + ll) < (REVIVE_ATS if was_off else BE)) or (was_off and not ok):
                rule['status'] = 'off'
                rule['off_reason'] = (f'{lw}-{ll} against the spread since {rule["since"]}; back on at '
                                      f'{round(100 * REVIVE_ATS, 1)}% with the full bar cleared')
        if rule:
            out['rules'][DASH[lg]] = rule
    if DASH[lg] in early:
        e['early_line'] = early[DASH[lg]]
    b = BT.get(DASH[lg])
    if b and b.get('ats'):
        e['backtest'] = {'games': b['games'], 'seasons': b.get('seasons'), 'line': b.get('line'), 'ats': ats_stats(b['ats']['w'], b['ats']['l']),
                         'su_model': b.get('su_model'), 'su_vegas': b.get('su_vegas'), 'source': b.get('source')}
    out['leagues'][DASH[lg]] = e

out['leagues'].setdefault('cfb', {})['opener_backtest'] = dict(CFB_OPENER, ats=ats_stats(CFB_OPENER['w'], CFB_OPENER['l']))

# email when a ★ rule changes status (on / off / proven / gone)
def _rule_txt(lg, r):
    if not r:
        return f'{lg.upper()}: ★ spread picks are off until a rule has 150+ graded games and beats break-even with 95% confidence'
    st = r.get('status')
    lv = r.get('live') or {}
    lt = f" · live ★ {lv['w']}-{lv['l']} ({lv['pct']}%)" if lv.get('w') is not None and (lv['w'] + lv['l']) else ''
    if st == 'off':
        return f"{lg.upper()} ★ value picks switched OFF: {r.get('off_reason')}"
    return f"{lg.upper()} ★ value picks now {st.upper()} (model {r.get('gap_min')}+ pts off the line){lt}"
changes = []
for lg in sorted(set(OLD_RULES) | set(out['rules'])):
    a, b = OLD_RULES.get(lg), out['rules'].get(lg)
    if (a or {}).get('status') != (b or {}).get('status') or bool(a) != bool(b):
        changes.append(_rule_txt(lg, b))
if changes:
    print('rule changes:', changes)
    if OLD_RULES:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import notify
        notify.email('Star rule change ' + out['updated'][:10], '\n'.join(changes), 0)

path = os.path.join(DATA, 'model_eval.json')
old = None
try:
    old = json.load(open(path))
except Exception:
    pass
if old and {k: v for k, v in old.items() if k != 'updated'} == {k: v for k, v in out.items() if k != 'updated'}:
    print('model_eval.json: unchanged')
else:
    json.dump(out, open(path, 'w'), ensure_ascii=False, indent=1)
    print('model_eval.json: updated')
for k, v in out['leagues'].items():
    if 'n' in v:
        print(f"{k:4} n={v['n']:5} LL model {v['logloss_model']} vs market {v['logloss_market']}  w={v['blend_w']} ci={v['blend_ci90']} use={v['w_use']}"
              f"  ATS {v.get('ats', {}).get('pct')} z={v.get('ats', {}).get('z')}  zones {v['zones']}")
print('rules:', json.dumps(out['rules']))
