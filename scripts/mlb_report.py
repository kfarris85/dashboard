"""MLB weekly results report on GitHub Actions (built Dec 31, 2026; replaces the Claude task "Weekly MLB Results Report").

    python3 -I scripts/mlb_report.py <repo dir> [--week YYYY-MM-DD (a Monday)] [--dry]

Mondays, after the MLB Model run has graded Sunday. Reads data/mlb/ picks, results and clv for last Monday-Sunday, adds the
closing run line and total (ESPN) and who really started (MLB box scores), and writes to data/mlb/reports/:
  <monday>_report.csv  one row per game         <monday>_ideas.csv  patterns worth a backtest (the Monthly Model Review reads both)
  <monday>.md          the readable report, also emailed as a short summary
It never changes the model or the picks. Statistical comparison only - not betting advice.
"""
import sys, os, csv, glob, re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
ARGS = sys.argv[:]; sys.argv = [ARGS[0], ARGS[1], '-']              # mlb_daily reads its own arguments when imported
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mlb_daily as M
import notify

arg = lambda k: ARGS[ARGS.index(k) + 1] if k in ARGS else None
DRY = '--dry' in ARGS
MON = date.fromisoformat(arg('--week')) if arg('--week') else M.TODAY - timedelta(days=M.TODAY.weekday() + 7)
DIR = os.path.join(M.OUT, 'reports')
num, log = M.num, M.log
MDD = lambda d: f'{d:%b} {d.day}'
COLS = ['league', 'season', 'week', 'game_id', 'game_pk', 'date', 'game', 'away', 'home', 'away_sp', 'home_sp', 'sp_status', 'away_sp_actual', 'home_sp_actual', 'starters_ok', 'final', 'innings',
        'pick', 'win_pct', 'confidence', 'result', 'vegas_pct', 'vegas_fav', 'vegas_result', 'best_pick', 'proj_away', 'proj_home', 'run_error', 'run_line', 'run_line_result',
        'side', 'model_edge', 'clv_prob', 'pick_move', 'formula_total', 'market_total', 'close_total', 'actual_total', 'lean', 'lean_result', 'lean_result_close', 'note']
ICOLS = ['league', 'season', 'week', 'idea', 'evidence', 'n', 'status']


def outcome(ok):
    return '✓' if ok > 0 else '✗' if ok < 0 else 'P'


def actual(pk):
    """(away starter, home starter, innings) from the box score"""
    try:
        b = M.get(f'{M.API}/game/{pk}/boxscore'); l = M.get(f'{M.API}/game/{pk}/linescore') or {}; out = []
        for s in ('away', 'home'):
            t = b['teams'][s]; p = t.get('pitchers') or []; out.append(t['players'][f'ID{p[0]}']['person']['fullName'] if p else '')
        return out[0], out[1], l.get('currentInning') or ''
    except Exception as e:
        M.notes.append(f'box score {pk}: {e}'); return '', '', ''


def week_rows():
    R = []
    for k in range(7):
        d = MON + timedelta(days=k); P = {p['Game PK']: p for p in M.rows(os.path.join(M.OUT, 'picks', f'{d}.csv'))}; G = M.rows(os.path.join(M.OUT, 'results', f'{d}.csv'))
        if P and not G:
            M.problems.append(f'{d}: {len(P)} picks but no graded results, so that day is missing')
        C = {c['game_key']: c for c in M.rows(os.path.join(M.OUT, 'clv', f'results_{d}.csv'))}
        R += [(P.get(g['Game PK'], {}), g, C.get(g['Game ID'] or g['Game PK'], {})) for g in G]
    with ThreadPoolExecutor(6) as ex:
        A = list(ex.map(lambda x: actual(x[1]['Game PK']), R)); L = list(ex.map(lambda x: M.close_line(x[1]['Game ID']) if x[1]['Game ID'] else None, R))
    return [build(*r, a, l or {}) for r, a, l in zip(R, A, L)]


def build(p, g, c, act, cl):
    sc = re.match(r'^(\S+) (\d+)–(\S+) (\d+)$', g['Final']); a, h = int(sc[2]), int(sc[4]); ph = g['Pick'] == g['Home']; v = num(g['Vegas %'])
    fav = '' if v is None or v == 50 else g['Pick'] if v > 50 else g['Away'] if ph else g['Home']; winner = g['Home'] if h > a else g['Away']
    rl = rr = ''; sp = cl.get('spread')
    if sp and cl.get('home_ml') and cl.get('away_ml'):                 # the favorite lays the runs; equal prices keep ESPN's sign
        hl = abs(sp) if cl['home_ml'] > cl['away_ml'] else -abs(sp) if cl['home_ml'] < cl['away_ml'] else sp; mine = hl if ph else -hl
        rl, rr = f"{g['Pick']} {mine:+g}", outcome((h - a if ph else a - h) + mine)
    ct, mt, lean = cl.get('total'), num(g['Market Total']), g['Total Lean']; ft = num(g['Formula Total']); t = a + h
    def led(x):
        return '' if x is None or ft is None or ft == x else 'P' if t == x else '✓' if (t > x) == (ft > x) else '✗'
    nv = M.novig(cl.get('home_ml'), cl.get('away_ml')); mv = '' if nv is None or v is None else round(100 * (nv if ph else 1 - nv) - v, 1)
    ok = '' if not all(act[:2]) or not p else '✓' if all(M.norm(x) == M.norm(y) for x, y in ((p['Away SP'], act[0]), (p['Home SP'], act[1]))) else '✗'; note = []
    if ok == '✗':
        note.append('starter changed: ' + ', '.join(f'{x or "none listed"} -> {y}' for x, y in ((p['Away SP'], act[0]), (p['Home SP'], act[1])) if M.norm(x) != M.norm(y)))
    if act[2] and int(act[2]) > 9:
        note.append(f'{act[2]} innings')
    pa, pho = num(p.get('Proj Away')), num(p.get('Proj Home'))
    return dict(league='MLB', season=g['Date'][:4], week=str(MON), game_id=g['Game ID'], game_pk=g['Game PK'], date=g['Date'], game=p.get('Game') or f"{g['Away']} @ {g['Home']}", away=g['Away'], home=g['Home'],
                away_sp=p.get('Away SP', ''), home_sp=p.get('Home SP', ''), sp_status=p.get('SP status', ''), away_sp_actual=act[0], home_sp_actual=act[1], starters_ok=ok, final=g['Final'], innings=act[2],
                pick=g['Pick'], win_pct=g['Win %'], confidence=p.get('Confidence', ''), result=g['Result'], vegas_pct=g['Vegas %'], vegas_fav=fav, vegas_result='' if not fav else '✓' if fav == winner else '✗',
                best_pick=g['Best Pick'], proj_away=p.get('Proj Away', ''), proj_home=p.get('Proj Home', ''), run_error='' if pa is None or pho is None else round((h - a) - (pho - pa), 1), run_line=rl, run_line_result=rr,
                side=c.get('side', ''), model_edge=c.get('model_edge', ''), clv_prob=c.get('clv_prob', ''), pick_move=mv, formula_total=g['Formula Total'], market_total=g['Market Total'], close_total='' if ct is None else ct,
                actual_total=t, lean=lean, lean_result=g['O/U Result'], lean_result_close=led(ct), note='; '.join(note))


# ---------- numbers ----------
def rec(R, k='result'):
    w, l = sum(r[k] == '✓' for r in R), sum(r[k] == '✗' for r in R); return w, l


def show(R, k='result'):
    w, l = rec(R, k); return f'{w}-{l} ({100 * w / (w + l):.0f}%)' if w + l else '-'


def mean(x):
    return sum(x) / len(x) if x else None


nums = lambda R, k: [float(r[k]) for r in R if str(r[k]) not in ('', 'None')]


def summary(W, T):
    lined = lambda R: [r for r in R if r['vegas_result']]
    rows_ = [('Winners, all picks', lambda R: show(R)), ('★ Best Picks', lambda R: show([r for r in R if r['best_pick'] == '★'])), ('Model, games with a line', lambda R: show(lined(R))),
             ('Vegas favorite, same games', lambda R: show(lined(R), 'vegas_result')), ('Run line', lambda R: show(R, 'run_line_result')), ('Over/under lean', lambda R: show(R, 'lean_result')),
             ('Over/under, 1+ run gap', lambda R: show([r for r in R if r['market_total'] and r['formula_total'] and abs(float(r['formula_total']) - float(r['market_total'])) >= 1], 'lean_result')),
             ('Listed starters started', lambda R: show(R, 'starters_ok'))]
    return ['| | This week | Season |', '|---|---|---|'] + [f'| {n} | {f(W)} | {f(T)} |' for n, f in rows_]


def moves(R):
    x = nums(R, 'clv_prob'); up, dn = sum(v > 0 for v in x), sum(v < 0 for v in x)
    if not up + dn:
        return 'no line moves graded yet'
    v = 'too early to read' if len(x) < 300 else 'possible edge, worth a closer look' if mean(x) > 1 and up / (up + dn) >= .55 else 'no edge showing'
    return f'{len(x)} games, the line moved toward the model {100 * up / (up + dn):.0f}% of the time, {mean(x):+.1f} points on average: {v}'


def groups(T):
    wp = lambda r: float(r['win_pct']); v = lambda r: num(r['vegas_pct']); gap = lambda r: None if v(r) is None else wp(r) - v(r)
    return [('Home or road pick', 'Home', lambda r: r['pick'] == r['home'], 'Road', lambda r: r['pick'] == r['away']),
            ('Favorite or underdog', 'Favorite', lambda r: (v(r) or 0) > 50, 'Underdog', lambda r: v(r) is not None and v(r) < 50),
            ('Starters', 'Confirmed', lambda r: r['sp_status'] == 'Confirmed', 'Not confirmed', lambda r: r['sp_status'] not in ('', 'Confirmed')),
            ('Model against Vegas on the pick', 'Model higher by 3+', lambda r: gap(r) is not None and gap(r) >= 3, 'Within 3', lambda r: gap(r) is not None and abs(gap(r)) < 3)]


def ideas(T):
    """Same bar as the old task: 40+ games and a clear gap. Each group is compared on results against its own expected win %,
    because favorites should win more often than underdogs."""
    out = []; x = nums(T, 'run_error')
    add = lambda idea, ev, n: out.append(dict(league='MLB', season=MON.year, week=str(MON), idea=idea, evidence=ev, n=n, status='new'))
    if len(x) >= 40:
        m = mean(x); se = (sum((y - m) ** 2 for y in x) / (len(x) - 1)) ** .5 / len(x) ** .5
        if abs(m) > .4:
            add(f"home field looks {'too small' if m > 0 else 'too big'} - test a {'larger' if m > 0 else 'smaller'} home edge", f'home teams {m:+.2f} runs against the projection, z {m / se:.1f}', len(x))
    for name, la, fa, lb, fb in groups(T):
        A, B = [r for r in T if fa(r)], [r for r in T if fb(r)]
        if min(len(A), len(B)) < 40:
            continue
        d = lambda R: 100 * mean([r['result'] == '✓' for r in R]) - mean([float(r['win_pct']) for r in R]); a, b = d(A), d(B); z = (a - b) / (2500 / len(A) + 2500 / len(B)) ** .5
        if abs(a - b) >= 6:
            add(f"{name.lower()}: win % may be off for '{la if a < b else lb}' - test an adjustment", f'{la} {a:+.1f} pts against its stated win % ({show(A)}), {lb} {b:+.1f} ({show(B)}), z {z:.1f}', len(A) + len(B))
    t = [(float(r['actual_total']) - float(r['formula_total'])) for r in T if r['formula_total'] not in ('', None)]
    if len(t) >= 40 and abs(mean(t)) > .5:
        add(f"formula total runs {'low' if mean(t) > 0 else 'high'} - test a level fix", f'actual totals {mean(t):+.2f} runs against the formula', len(t))
    out.sort(key=lambda i: -abs(float((re.search(r'z (-?[\d.]+)', i['evidence']) or [0, 0])[1]))); return out[:3]


def markdown(W, T, I):
    sun = MON + timedelta(days=6); o = [f'# MLB week of {MDD(MON)} to {MDD(sun)}', ''] + summary(W, T)
    e = lambda R: mean([abs(x) for x in nums(R, 'run_error')]); ft = [(abs(float(r['actual_total']) - float(r['formula_total'])), abs(float(r['actual_total']) - float(r['close_total']))) for r in T if r['formula_total'] and r['close_total'] not in ('', None)]
    o += ['', f'- **Line movement, season:** {moves(T)}.', f'- **Run margin:** off by {e(W) or 0:.1f} runs a game this week, {e(T) or 0:.1f} this season.']
    if ft:
        o.append(f'- **Totals, season:** the formula misses by {mean([x[0] for x in ft]):.1f} runs, the closing line by {mean([x[1] for x in ft]):.1f}.')
    o += ['', '## Win % check, season', '', '| Model said | Record | Won | Expected |', '|---|---|---|---|']
    for n, lo, hi in M.BANDS:
        R = [r for r in T if lo <= float(r['win_pct']) < hi]; w, l = rec(R)
        if R:
            o.append(f'| {n}% | {w}-{l} | {100 * w / len(R):.0f}% | {mean([float(r["win_pct"]) for r in R]):.0f}% |')
    bad = sorted((r for r in W if r['result'] == '✗'), key=lambda r: -float(r['win_pct']))[:3]
    if bad:
        o += ['', '## Biggest misses', ''] + [f"- **{r['game']}, {MDD(date.fromisoformat(r['date']))}:** {r['pick']} at {float(r['win_pct']):.0f}%, lost {r['final']}." + (f" {r['note'][0].upper() + r['note'][1:]}." if r['note'] else '') for r in bad]
    o += ['', '## Patterns, season', '', '| Split | Record | Won | Model said |', '|---|---|---|---|']
    for name, la, fa, lb, fb in groups(T):
        for lab, f in ((la, fa), (lb, fb)):
            R = [r for r in T if f(r)]
            if R:
                o.append(f"| {name}: {lab} | {'-'.join(map(str, rec(R)))} | {100 * rec(R)[0] / len(R):.0f}% | {mean([float(r['win_pct']) for r in R]):.0f}% |")
    o += ['', '## Ideas to test', ''] + ([f"- {i['idea'][0].upper() + i['idea'][1:]}. {i['evidence'][0].upper() + i['evidence'][1:]} ({i['n']} games)." for i in I] + ['', 'A z between -2 and 2 is often just luck. The monthly review backtests these before anything changes.'] if I else ['None yet. An idea needs 40+ games and a clear gap.'])
    o += ['', '## Every game', '']
    for d in sorted({r['date'] for r in W}):
        R = [r for r in W if r['date'] == d]; D = date.fromisoformat(d); o += [f'**{D:%a} {MDD(D)}: {"-".join(map(str, rec(R)))}**', '', '| Pick | Win % | Final | | Run line | Total |', '|---|---|---|---|---|---|']
        o += [f"| {r['pick']}{' ★' if r['best_pick'] else ''} | {float(r['win_pct']):.0f} | {r['final']} | {r['result']} | {r['run_line']} {r['run_line_result']} | {r['lean']} {r['market_total']} {r['lean_result']} |" for r in R] + ['']
    o += ['Totals and run lines are for information only: in backtests they ran about 50-50. Not betting advice.', '', 'Sources: MLB stats API (scores, box scores), ESPN (lines).']
    return '\n'.join(o) + '\n'


def main():
    log(f'MLB weekly report, week of {MON}' + (' (dry)' if DRY else ''))
    if MON.weekday():
        raise RuntimeError(f'{MON} is not a Monday')
    f = lambda s: os.path.join(DIR, f'{MON}{s}')
    if M.AUTO_RUN and os.path.exists(f('_report.csv')):
        return log('already written')
    W = week_rows()
    if not W:
        return log('no graded picks that week - nothing to report')
    T = [r for x in sorted(glob.glob(os.path.join(DIR, f'{MON.year}-*_report.csv'))) if os.path.basename(x)[:10] < str(MON) for r in M.rows(x)] + [{k: str(v) for k, v in r.items()} for r in W]; W = T[-len(W):]
    if len({r['game_pk'] for r in W}) != len(W):
        M.problems.append('a game was counted twice')
    if rec(W) != tuple(map(sum, zip(*[rec([{'result': g['Result']} for g in M.rows(os.path.join(M.OUT, 'results', f'{MON + timedelta(days=k)}.csv'))]) for k in range(7)]))):
        M.problems.append("the report's record doesn't match the graded results")
    for k, lab in (('close_total', 'closing lines'), ('home_sp_actual', 'box scores')):
        n = sum(r[k] == '' for r in W)
        if n > len(W) / 4:
            M.problems.append(f'{lab} missing for {n} of {len(W)} games')
    I = ideas(T); md = markdown(W, T, I); log(md)
    if DRY:
        return
    M.write_csv(f('_report.csv'), W, COLS); M.write_csv(f('_ideas.csv'), I, ICOLS); open(f('.md'), 'w', encoding='utf-8').write(md)
    notify.email('MLB weekly report', f"**Week of {MDD(MON)} to {MDD(MON + timedelta(days=6))}**\n\n" + '\n'.join(summary(W, T)) + f"\n\nIdeas to test: {len(I) or 'none yet'}\n\n[Full report](https://github.com/{os.environ.get('GITHUB_REPOSITORY', '')}/blob/main/data/mlb/reports/{MON}.md)", 0)


if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        import traceback; traceback.print_exc(); M.problems.append(str(e))
    if M.notes:
        log('notes: ' + ' | '.join(M.notes))
    if M.problems:
        log('PROBLEMS:\n- ' + '\n- '.join(M.problems)); sys.exit(1)
