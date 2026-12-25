"""Live mode for scripts/nfl_weekly.py (Dec 20, 2026): everything the two Claude NFL tasks did after building the picks.

Imported by nfl_weekly.py; nothing here runs on its own. All output goes to data/nfl/ in the repo (the GitHub robot
login can read Drive but cannot create Drive files):
  picks/<SEASON>_wk<NN>_wed.csv | _sat.csv   the saved picks (same columns as the Claude task's Drive sheets, plus
                                             Date and Game ID; the Saturday file adds "Changed vs Wed")
  results/<SEASON>_wk<NN>.csv                last week's grade, Wednesday run (same columns as "<SEASON> Week N Results")
  clv/picks_<date>_<Wed|Sat>.csv             pick-time line log (same columns as Drive "NFL CLV Picks (...) data.csv")
  clv/results_<date>_<Wed|Sat>.csv           graded against ESPN's closing line (same columns as "NFL CLV Results")
  briefings/NFL_Week<N>_Briefing_<date>[_SatUpdate].pdf and the .xlsx behind it
  record.json                                season record (saved Wed + Sat picks), win % bands, CLV summary
Drive is still read for everything the Claude tasks saved before the move (Results sheets, CLV files, picks sheets).
"""
import os, re, csv, json, math, glob, sys, urllib.request
from datetime import datetime

NICK = {'Cardinals': 'ARI', 'Falcons': 'ATL', 'Ravens': 'BAL', 'Bills': 'BUF', 'Panthers': 'CAR', 'Bears': 'CHI', 'Bengals': 'CIN', 'Browns': 'CLE',
        'Cowboys': 'DAL', 'Broncos': 'DEN', 'Lions': 'DET', 'Packers': 'GB', 'Texans': 'HOU', 'Colts': 'IND', 'Jaguars': 'JAX', 'Chiefs': 'KC',
        'Raiders': 'LV', 'Chargers': 'LAC', 'Rams': 'LA', 'Dolphins': 'MIA', 'Vikings': 'MIN', 'Patriots': 'NE', 'Saints': 'NO', 'Giants': 'NYG',
        'Jets': 'NYJ', 'Eagles': 'PHI', 'Steelers': 'PIT', '49ers': 'SF', 'Seahawks': 'SEA', 'Buccaneers': 'TB', 'Titans': 'TEN', 'Commanders': 'WAS'}
NAME = {v: k for k, v in NICK.items()}
CLV_FOLDER = '1nNgr2Cusif40YnDW7oR8pHVtMjeJGwC0'
PICK_COLS = ['Kickoff', 'Away', 'Home', 'Proj Away', 'Proj Home', 'Probable Winner', 'Win %', 'Confidence', 'Moneyline', 'Vegas Win % (pick)',
             'Spread', 'Spread Pick', 'Cover %', 'Model vs Vegas', 'Why', 'Formula Total', 'Market Total', 'Total Lean', 'Date', 'Game ID']
RES_COLS = ['Kickoff', 'Away', 'Home', 'Final', 'Wed Pick', 'Wed Win %', 'Wed Best Pick', 'Wed Win', 'Wed Spread Pick', 'Wed ATS',
            'Sat Pick', 'Sat Win %', 'Sat Best Pick', 'Sat Win', 'Sat Spread Pick', 'Sat ATS', 'Game ID']
CLV_COLS = ['league', 'season', 'game_key', 'game_date', 'kickoff_ct', 'away', 'home', 'run', 'captured_at_ct', 'line_source', 'model_pick',
            'model_win_pct', 'best_pick', 'side', 'side_spread_at_pick', 'side_ml_at_pick', 'side_novig_at_pick', 'model_edge']
CLV_RES = CLV_COLS + ['close_source', 'side_spread_close', 'side_ml_close', 'side_novig_close', 'clv_pts', 'clv_prob', 'beat_close', 'final', 'side_result']
BANDS = [('50–59%', 50, 60), ('60–69%', 60, 70), ('70–79%', 70, 80), ('80%+', 80, 101)]
PAGES = 'https://kfarris85.github.io/dashboard/data/nfl/briefings/'


class Live:
    def __init__(self, w, nfld, test=False):
        """w = the nfl_weekly module (helpers, SEASON, NOW, problems/notes); nfld = data/nfl (or a scratch copy in test mode)."""
        self.w, self.D, self.test = w, nfld, test
        for d in ('picks', 'results', 'clv', 'briefings'):
            os.makedirs(os.path.join(nfld, d), exist_ok=True)
        self._clvf = None

    # ---------- small helpers ----------
    @staticmethod
    def clean(n):
        return str(n or '').replace(' *', '').strip()

    @staticmethod
    def fnum(v, d=1):
        if v is None or v == '':
            return ''
        return str(int(round(float(v)))) if d == 0 else f'{round(float(v), d):g}'

    @staticmethod
    def write(path, rows, cols):
        with open(path, 'w', newline='', encoding='utf-8') as fh:
            w = csv.DictWriter(fh, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(rows)

    @staticmethod
    def read(path):
        with open(path, encoding='utf-8-sig') as fh:
            return list(csv.DictReader(fh))

    @staticmethod
    def novig(ml_side, ml_other):
        def p(ml):
            ml = float(ml)
            return 100 / (ml + 100) if ml > 0 else -ml / (-ml + 100)
        try:
            a, b = p(ml_side), p(ml_other)
            return 100 * a / (a + b)
        except (TypeError, ValueError, ZeroDivisionError):
            return None

    @staticmethod
    def side_line(sp):
        m = re.match(r'^(.*\S)\s+([+-]?\d+(?:\.\d+)?)$', str(sp or '').strip())
        return (m.group(1).replace(' *', '').strip(), float(m.group(2))) if m else (None, None)

    def ptag(self, run):
        return f"{self.w.TODAY:%Y-%m-%d}_{'Sat' if run == 'sat' else 'Wed'}"

    def drive_clv(self):
        if self._clvf is None:
            self._clvf = self.w.ls(CLV_FOLDER)
        return self._clvf

    def drive_csv(self, f):
        return list(csv.DictReader(self.w.dl(f).decode('utf-8-sig').splitlines()))

    # ---------- saved picks (repo first, then the Claude task's Drive sheet) ----------
    def saved_picks(self, files, week, run):
        p = os.path.join(self.D, 'picks', f'{self.w.SEASON}_wk{week:02d}_{run}.csv')
        if os.path.exists(p):
            return self.read(p), f"{self.w.SEASON} Week {week} Picks{' — Saturday update' if run == 'sat' else ''} (repo)"
        f = self.w.picks_sheet(files, week, sat=(run == 'sat'))
        return (self.w.sheet_rows(f['id']), f['name']) if f else (None, None)

    def save_picks(self, picks, week, run, G, wed_rows=None):
        rows = []
        gid = {(NAME.get(g.away_team), NAME.get(g.home_team)): g for _, g in
               G[(G.season == self.w.SEASON) & (G.week == week) & (G.game_type == 'REG')].iterrows()}
        W = {(self.clean(r['Away']), self.clean(r['Home'])): r for r in wed_rows or []}
        for p in picks:
            g = gid.get((self.clean(p['Away']), self.clean(p['Home'])))
            r = dict(p); r['Date'] = g.gameday if g is not None else ''; r['Game ID'] = g.game_id if g is not None else ''
            if run == 'sat':
                r['Changed vs Wed'] = self.changed(W.get((self.clean(p['Away']), self.clean(p['Home']))), p)
            rows.append(r)
        cols = PICK_COLS[:15] + (['Changed vs Wed'] if run == 'sat' else []) + PICK_COLS[15:]
        path = os.path.join(self.D, 'picks', f'{self.w.SEASON}_wk{week:02d}_{run}.csv')
        self.write(path, rows, cols)
        self.w.log(f'saved {os.path.relpath(path, self.D)} ({len(rows)} games)')
        return rows

    def changed(self, wed, sat):
        if not wed:
            return 'Not in the Wednesday picks'
        n = self.w.num
        out = []
        wp, sp = self.clean(wed.get('Probable Winner')), self.clean(sat.get('Probable Winner'))
        ww, sw = n(wed.get('Win %')), n(sat.get('Win %'))
        if wp != sp:
            out.append(f"PICK FLIPPED {wp} {self.fnum(ww, 0)}% → {sp} {self.fnum(sw, 0)}%")
        elif ww is not None and sw is not None and round(ww) != round(sw):
            out.append(f"Win % {self.fnum(ww, 0)} → {self.fnum(sw, 0)}")
        wb, sb = '★' in str(wed.get('Confidence', '')), '★' in str(sat.get('Confidence', ''))
        if wb != sb:
            out.append('Best Pick ★ added' if sb else 'Best Pick ★ dropped')
        if str(wed.get('Spread', '')).strip() != str(sat.get('Spread', '')).strip():
            out.append(f"spread {wed.get('Spread')} → {sat.get('Spread')}")
        for k in ('Away', 'Home'):
            if str(wed.get(k, '')).strip() != str(sat.get(k, '')).strip():
                out.append(f"QB change ({self.clean(sat.get(k))})")
        if out and wp == sp:
            out.append('pick same')
        return '; '.join(out) or 'No change'

    # ---------- grading (Wednesday run) ----------
    def grade_week(self, G, files, week, force=False):
        S = self.w.SEASON
        path = os.path.join(self.D, 'results', f'{S}_wk{week:02d}.csv')
        if os.path.exists(path) and not force:
            return None
        if not force and any(f['name'] == f'{S} Week {week} Results' for f in files):
            self.w.log(f'week {week}: already graded in Drive by the Claude task'); return None
        wk = G[(G.season == S) & (G.week == week) & (G.game_type == 'REG')]
        if wk.empty or wk.result.isna().any():
            self.w.notes.append(f'week {week} not all final yet: not graded'); return None
        wed, wname = self.saved_picks(files, week, 'wed')
        if not wed:
            self.w.notes.append(f'no saved Wednesday picks for week {week}: not graded'); return None
        sat, sname = self.saved_picks(files, week, 'sat')
        W = {(self.clean(r['Away']), self.clean(r['Home'])): r for r in wed}
        Sa = {(self.clean(r['Away']), self.clean(r['Home'])): r for r in sat or []}
        n = self.w.num
        out = []
        for _, g in wk.sort_values(['gameday', 'gametime']).iterrows():
            a, h = NAME.get(g.away_team), NAME.get(g.home_team)
            r = W.get((a, h))
            if not r:
                self.w.problems.append(f'week {week}: {a} @ {h} missing from the saved Wednesday picks'); continue
            sa, sh = int(g.away_score), int(g.home_score)

            def cols(p):
                pick = self.clean(p.get('Probable Winner'))
                win = 'T' if sa == sh else ('✓' if (pick == a) == (sa > sh) else '✗')
                team, ln = self.side_line(p.get('Spread Pick'))
                ats = ''
                if team in (a, h) and ln is not None:
                    me, op = (sa, sh) if team == a else (sh, sa)
                    v = me + ln - op
                    ats = 'P' if v == 0 else '✓' if v > 0 else '✗'
                wp = n(p.get('Win %'))
                return [pick, '' if wp is None else self.fnum(wp, 0), '★' if '★' in str(p.get('Confidence', '')) else '', win, p.get('Spread Pick', ''), ats]
            wc = cols(r)
            sc = cols(Sa.get((a, h)) or r) if sat else [''] * 6
            out.append(dict(zip(RES_COLS, [r.get('Kickoff', ''), a, h, f'{a} {sa}–{h} {sh}'] + wc + sc + [g.game_id])))
        self.write(path, out, RES_COLS)
        rec = lambda c: (sum(1 for x in out if x[c] == '✓'), sum(1 for x in out if x[c] == '✗'))
        self.w.log(f"graded week {week} from {wname}{' + ' + sname if sname else ''}: Wed {rec('Wed Win')[0]}–{rec('Wed Win')[1]}, "
                   f"ATS {rec('Wed ATS')[0]}–{rec('Wed ATS')[1]}")
        return dict(week=week, rows=out, path=path)

    def results_rows(self, files):
        """Every graded week this season: repo results files, then Drive "<SEASON> Week N Results" sheets for weeks the repo lacks."""
        S, out, have = self.w.SEASON, [], set()
        for p in sorted(glob.glob(os.path.join(self.D, 'results', f'{S}_wk*.csv'))):
            wk = int(re.search(r'_wk(\d+)\.csv$', p).group(1)); have.add(wk)
            for r in self.read(p):
                r['_week'] = wk; out.append(r)
        for f in files:
            m = re.match(rf'^{S} Week (\d+) Results$', f['name'])
            if m and f['mimeType'].endswith('spreadsheet') and int(m.group(1)) not in have:
                for r in self.w.sheet_rows(f['id']):
                    r['_week'] = int(m.group(1)); out.append(r)
        return out

    # ---------- CLV ----------
    def espn_lines(self, week):
        sb = self.w.get(f'{self.w.ESPN}/scoreboard?seasontype=2&week={week}&dates={self.w.SEASON}') or {}
        out = {}
        for e in sb.get('events') or []:
            c = (e.get('competitions') or [{}])[0]
            o = (c.get('odds') or [None])[0]
            if o:
                out[str(e.get('id'))] = o
        self.w.log(f'ESPN scoreboard: odds for {len(out)} games')
        return out

    def home_line(self, o, home):
        d = str((o or {}).get('details') or '').strip()
        if not d:
            return None
        if d.upper() in ('EVEN', 'PK', 'PICK', 'PICKEM'):
            return 0.0
        m = re.match(r'^([A-Z]{2,4})\s+([+-]?\d+(?:\.\d+)?)$', d)
        if not m:
            return None
        fav = self.w.ESPN2NFLV.get(m.group(1), m.group(1)); v = abs(float(m.group(2)))
        hl = -v if fav == home else v
        sp = self.w.num(o.get('spread'))
        if sp is not None and sp != 0 and (sp < 0) != (hl < 0) and abs(sp) == v:
            self.w.notes.append(f'ESPN details "{d}" and spread {sp} disagree for {home}: used details')
        return hl

    def log_clv(self, picks, G, week, run):
        S = self.w.SEASON
        lines = self.espn_lines(week)
        cap = datetime.now(self.w.CT).strftime('%Y-%m-%d %H:%M')
        gm = {(NAME.get(g.away_team), NAME.get(g.home_team)): g for _, g in G[(G.season == S) & (G.week == week)].iterrows()}
        n, rows = self.w.num, []
        for p in picks:
            a, h = self.clean(p['Away']), self.clean(p['Home'])
            g = gm.get((a, h))
            team, _ = self.side_line(p.get('Spread Pick'))
            if g is None or team not in (a, h):
                continue
            A, H = g.away_team, g.home_team
            home = team == h
            o = lines.get(str(int(g.espn)) if str(g.espn) not in ('', 'nan') else '')
            hl = self.home_line(o, H) if o else None
            if hl is not None:
                src = f"ESPN scoreboard ({((o.get('provider') or {}).get('name') or 'ESPN')})"
                aml, hml = ((o.get('awayTeamOdds') or {}).get('moneyLine'), (o.get('homeTeamOdds') or {}).get('moneyLine'))
            else:
                if n(g.spread_line) is None:
                    continue
                hl, src = -float(g.spread_line), 'nflverse games.csv'
                aml, hml = g.away_moneyline, g.home_moneyline
            ss = hl if home else -hl
            sml, oml = (hml, aml) if home else (aml, hml)
            nv = self.novig(sml, oml) if sml not in (None, '') and oml not in (None, '') else None
            ps, po = (n(p['Proj Home']), n(p['Proj Away'])) if home else (n(p['Proj Away']), n(p['Proj Home']))
            k = str(p.get('Kickoff', ''))
            rows.append({'league': 'NFL', 'season': S, 'game_key': g.game_id, 'game_date': g.gameday,
                         'kickoff_ct': re.sub(r'^[A-Za-z]{3} \d{1,2}/\d{1,2} ', '', k), 'away': A, 'home': H, 'run': 'Sat' if run == 'sat' else 'Wed',
                         'captured_at_ct': cap, 'line_source': src, 'model_pick': self.clean(p['Probable Winner']),
                         'model_win_pct': '' if n(p['Win %']) is None else f"{n(p['Win %']):.1f}", 'best_pick': '★' if '★' in str(p.get('Confidence', '')) else '',
                         'side': H if home else A, 'side_spread_at_pick': f'{ss:g}', 'side_ml_at_pick': '' if sml in (None, '') else f'{float(sml):g}',
                         'side_novig_at_pick': '' if nv is None else f'{nv:.1f}', 'model_edge': f'{(ps - po) + ss:.1f}'})
        path = os.path.join(self.D, 'clv', f'picks_{self.ptag(run)}.csv')
        self.write(path, rows, CLV_COLS)
        self.w.log(f'CLV log: {len(rows)} games -> {os.path.relpath(path, self.D)}')
        return rows

    def grade_clv(self, G, force_week=None):
        """Grade every CLV picks log (repo files, and the Claude task's Drive files) that has no results yet and whose games are final."""
        S, out = self.w.SEASON, []
        fin = {g.game_id: g for _, g in G[(G.season == S) & G.result.notna()].iterrows()}
        todo = []
        for p in sorted(glob.glob(os.path.join(self.D, 'clv', 'picks_*.csv'))):
            tag = os.path.basename(p)[6:-4]
            todo.append((tag, lambda p=p: self.read(p), None))
        dfiles = self.drive_clv()
        dnames = {f['name'] for f in dfiles}
        for f in dfiles:
            m = re.fullmatch(r'NFL CLV Picks \((\d{4}-\d{2}-\d{2}) (Wed|Sat)\) data\.csv', f['name'])
            if m:
                todo.append((f'{m.group(1)}_{m.group(2)}', lambda f=f: self.drive_csv(f), f"NFL CLV Results ({m.group(1)} {m.group(2)}) data.csv"))
        seen = set()
        for tag, rows_of, dres in todo:
            if tag in seen:
                continue
            seen.add(tag)
            rp = os.path.join(self.D, 'clv', f'results_{tag}.csv')
            rows = None
            if force_week is None:
                if os.path.exists(rp) or (dres and dres in dnames):
                    continue
            else:
                rows = rows_of()
                if not rows or any(int(r['game_key'].split('_')[1]) != force_week for r in rows):
                    continue
            rows = rows if rows is not None else rows_of()
            if not rows or str(rows[0].get('season')) != str(S) or any(r['game_key'] not in fin for r in rows):
                continue
            res = [self.clv_row(r, fin[r['game_key']]) for r in rows]
            self.write(rp, res, CLV_RES)
            self.w.log(f'CLV graded {tag}: {len(res)} games')
            out.append((tag, res, dres))
        return out

    def clv_row(self, r, g):
        n = self.w.num
        x = dict(r)
        side_home = r['side'] == g.home_team
        close, src, sml, oml = None, '', None, None
        if str(r.get('line_source', '')).startswith('ESPN') and str(g.espn) not in ('', 'nan'):
            s = self.w.get(f'{self.w.ESPN}/summary?event={int(g.espn)}') or {}
            pc = (s.get('pickcenter') or [None])[0]
            if pc:
                hl = self.home_line(pc, g.home_team)
                if hl is not None:
                    close = hl if side_home else -hl
                    src = f"ESPN summary ({((pc.get('provider') or {}).get('name') or 'ESPN')})"
                    h_ml, a_ml = (pc.get('homeTeamOdds') or {}).get('moneyLine'), (pc.get('awayTeamOdds') or {}).get('moneyLine')
                    sml, oml = (h_ml, a_ml) if side_home else (a_ml, h_ml)
        if close is None and n(g.spread_line) is not None:
            hl = -float(g.spread_line)
            close, src = (hl if side_home else -hl), 'nflverse games.csv (close)'
            sml, oml = (g.home_moneyline, g.away_moneyline) if side_home else (g.away_moneyline, g.home_moneyline)
        sa, sh = int(g.away_score), int(g.home_score)
        me, op = (sh, sa) if side_home else (sa, sh)
        at = n(r['side_spread_at_pick'])
        v = me + at - op if at is not None else None
        x.update({'final': f'{g.away_team} {sa}–{g.home_team} {sh}', 'side_result': '' if v is None else ('P' if v == 0 else '✓' if v > 0 else '✗')})
        if close is None or at is None:
            x.update({k: '' for k in ('close_source', 'side_spread_close', 'side_ml_close', 'side_novig_close', 'clv_pts', 'clv_prob', 'beat_close')})
            return x
        nvc = self.novig(sml, oml) if sml not in (None, '') and oml not in (None, '') and str(sml) != 'nan' else None
        clv = round(at - close, 1)
        nva = n(r.get('side_novig_at_pick'))
        x.update({'close_source': src, 'side_spread_close': f'{close:g}', 'side_ml_close': '' if sml in (None, '') or str(sml) == 'nan' else f'{float(sml):g}',
                  'side_novig_close': '' if nvc is None else f'{nvc:.1f}', 'clv_pts': f'{clv:g}',
                  'clv_prob': '' if nvc is None or nva is None else f'{nvc - nva:.1f}', 'beat_close': '✓' if clv > 0 else '=' if clv == 0 else '✗'})
        return x

    def clv_summary(self):
        """All graded CLV rows this season (repo + Drive), ESPN-line rows only, Wed and Sat separately."""
        S, rows = self.w.SEASON, {}
        for p in glob.glob(os.path.join(self.D, 'clv', 'results_*.csv')):
            for r in self.read(p):
                rows[(r['run'], r['game_key'])] = r
        for f in self.drive_clv():
            if re.fullmatch(r'NFL CLV Results \(\d{4}-\d{2}-\d{2} (Wed|Sat)\) data\.csv', f['name']):
                for r in self.drive_csv(f):
                    rows.setdefault((r['run'], r['game_key']), r)
        out = {}
        for run in ('Wed', 'Sat'):
            xs = [r for (rn, _), r in rows.items() if rn == run and str(r.get('season')) == str(S) and str(r.get('line_source', '')).startswith('ESPN')
                  and self.w.num(r.get('clv_pts')) is not None]

            def summ(xs):
                b = sum(1 for r in xs if r.get('beat_close') == '✓'); l = sum(1 for r in xs if r.get('beat_close') == '✗')
                return {'n': len(xs), 'beat': b, 'lost': l, 'flat': len(xs) - b - l,
                        'avg': round(sum(self.w.num(r['clv_pts']) for r in xs) / len(xs), 2) if xs else None,
                        'side': [sum(1 for r in xs if r.get('side_result') == '✓'), sum(1 for r in xs if r.get('side_result') == '✗')]}
            out[run] = summ(xs)
            out[run]['edge2'] = summ([r for r in xs if (self.w.num(r.get('model_edge')) or 0) >= 2])
        return out

    @staticmethod
    def clv_line(c, label):
        if not c or not c['n']:
            return f'CLV ({label}): nothing graded yet'
        bl = c['beat'] + c['lost']
        v = 'too early to read' if c['n'] < 300 else ('possible edge — worth a closer look' if c['avg'] > 0.5 and bl and c['beat'] / bl >= .55 else 'no edge showing')
        return (f"CLV ({label}, ESPN lines): {c['n']} graded · beat close {100 * c['beat'] / bl:.0f}% · avg {c['avg']:+.2f} pts · "
                f"at our number {c['side'][0]}–{c['side'][1]} · {v}") if bl else f"CLV ({label}): {c['n']} graded, no line moves yet"

    # ---------- record + phone ----------
    def record(self, res_rows, wp_rows, clv):
        W = lambda col, best=None: [sum(1 for r in res_rows if (best is None or '★' in (r.get(best) or '')) and (r.get(col) or '').strip() == s) for s in ('✓', '✗')]
        weeks = sorted({r['_week'] for r in res_rows})
        last = [r for r in res_rows if weeks and r['_week'] == weeks[-1]]
        L = lambda col, best=None: [sum(1 for r in last if (best is None or '★' in (r.get(best) or '')) and (r.get(col) or '').strip() == s) for s in ('✓', '✗')]
        bands = {b: [sum(1 for x in wp_rows if lo <= x[1] < hi and x[2]), sum(1 for x in wp_rows if lo <= x[1] < hi and not x[2])] for b, lo, hi in BANDS}
        rec = {'season': self.w.SEASON, 'updated': datetime.now(self.w.CT).strftime('%Y-%m-%d %H:%M CT'), 'weeks': f'{weeks[0]}–{weeks[-1]}' if weeks else '',
               'wed': {'all': W('Wed Win'), 'best': W('Wed Win', 'Wed Best Pick'), 'ats': W('Wed ATS')},
               'sat': {'all': W('Sat Win'), 'best': W('Sat Win', 'Sat Best Pick'), 'ats': W('Sat ATS')},
               'last': {'week': weeks[-1] if weeks else None, 'all': L('Wed Win'), 'best': L('Wed Win', 'Wed Best Pick'), 'ats': L('Wed ATS')},
               'bands': bands, 'clv': clv,
               'note': 'Saved Wednesday picks from Week 7 on (Weeks 1-6 were rebuilt with hindsight QBs and are not counted). Stats only, not betting advice.'}
        json.dump(rec, open(os.path.join(self.D, 'record.json'), 'w'), indent=1, ensure_ascii=False)
        return rec

    def phone(self, run, week, picks, rec, pdf_name, graded=None, clv_graded=None):
        X = lambda v: f'{v[0]}–{v[1]}'
        best = [p for p in picks if '★' in str(p.get('Confidence', ''))]
        lines = []
        if run == 'sat':
            ch = [f"{self.clean(p['Away'])} @ {self.clean(p['Home'])}: {p['Changed vs Wed']}" for p in picks if p.get('Changed vs Wed') not in ('No change', None, '')]
            lines += ['What changed since Wednesday:'] + (ch or ['no changes to picks']) + ['']
        lines += ['Best Picks: ' + (', '.join(f"{p['Probable Winner']} {p['Win %']} (Vegas {p['Vegas Win % (pick)']})" for p in best) or 'none')]
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import market_layer as ML
        def sh(p):      # what the dashboard shows: the Vegas favorite when the model goes against it
            a, w, t = ML.shown(self.clean(p['Probable Winner']), self.clean(p['Away']), self.clean(p['Home']), p['Win %'], p['Vegas Win % (pick)']); return f"{a} {w}{'%' if t else ''}{t}"
        lines += [f"{self.clean(p['Away'])} @ {self.clean(p['Home'])} → {sh(p)}{' ★' if '★' in str(p.get('Confidence', '')) else ''}"
                  f" · {p.get('Spread') or '—'} · tot {p.get('Formula Total') or '—'}/{p.get('Market Total') or '—'}" for p in picks]
        lines.append('')
        if graded:
            g = graded['rows']; c = lambda k: X([sum(1 for r in g if r[k] == '✓'), sum(1 for r in g if r[k] == '✗')])
            gb = [r for r in g if r['Wed Best Pick']]
            lines.append(f"Week {graded['week']} (saved Wed picks): {c('Wed Win')}, ★ {X([sum(1 for r in gb if r['Wed Win'] == '✓'), sum(1 for r in gb if r['Wed Win'] == '✗')])}, ATS {c('Wed ATS')}")
        lines.append(f"Season (Wk {rec['weeks']}): {X(rec['wed']['all'])}, ★ {X(rec['wed']['best'])}, ATS {X(rec['wed']['ats'])}")
        lines.append('By win %: ' + ' · '.join(f'{b} {X(v)}' for b, v in rec['bands'].items() if sum(v)))
        lines.append(self.clv_line(rec['clv'].get('Wed'), 'Wed picks'))
        if rec['clv'].get('Sat', {}).get('n'):
            lines.append(self.clv_line(rec['clv'].get('Sat'), 'Sat update'))
        if clv_graded:
            lines.append(f"Graded line moves for {', '.join(t for t, _, _ in clv_graded)}")
        lines += ['', f'Briefing PDF: {PAGES}{pdf_name}', 'Dashboard: https://kfarris85.github.io/dashboard/ · stats only, not betting advice']
        if self.w.problems:
            lines += [''] + ['⚠ ' + x for x in self.w.problems]
        title = f"NFL Week {week} {'— Saturday update' if run == 'sat' else 'picks'}: {len(picks)} games, {len(best)} best pick{'s' if len(best) != 1 else ''}"
        body = '\n'.join(lines)
        topic = os.environ.get('NTFY_TOPIC')
        if self.test or not topic:
            self.w.log(f'\n--- phone summary (not sent{" - test run" if self.test else ""}) ---\n{title}\n{body}')
            return
        try:
            urllib.request.urlopen(urllib.request.Request(f'https://ntfy.sh/{topic}', data=body.encode(),
                                   headers={'Title': title.replace('—', '-').encode('ascii', 'ignore').decode(), 'Tags': 'football',
                                            'Click': PAGES + pdf_name}), timeout=20)
        except Exception as e:
            self.w.log('ntfy failed:', e)
