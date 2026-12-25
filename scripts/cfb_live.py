"""Live mode for scripts/cfb_weekly.py (Dec 24 2026): everything the Claude tasks "Weekly NCAA Football Model" (Thursday) and
"Sunday NCAA Opening Lines" did. Imported by cfb_weekly.py. The GitHub robot login can read Drive but not create files there,
so all output goes to data/cfb/ in the repo:
  picks/<SEASON>_wk<NN>.csv        the week's saved picks: picks.py's columns + event_id, bowl, formula_total, market_total,
                                   total_lean. This is the file that gets graded.
  picks/<SEASON>_wk<NN>_upd.csv    run=reprice: same games not kicked off yet, current lines and ratings. Shown on the site, never graded.
  results/<SEASON>_wk<NN>.csv      grade.py's output (same columns as Drive "<SEASON> CFB Week N Results data.csv")
  clv/picks_<date>.csv, clv/picks_<date>_sunopen.csv and results_* for each (same columns as Drive "NCAAF CLV Picks/Results")
  briefings/NCAA_Week<N>_<date>.pdf, record.json
Weeks and line logs the Claude tasks saved in Drive are still read, and graded here if nobody graded them there.
"""
import os, re, csv, json, glob, sys, shutil, urllib.request
from datetime import datetime, timedelta
import pandas as pd

CLV_FOLDER = '1nNgr2Cusif40YnDW7oR8pHVtMjeJGwC0'
CLV_COLS = ['league', 'season', 'game_key', 'game_date', 'kickoff_ct', 'away', 'home', 'run', 'captured_at_ct', 'line_source', 'model_pick',
            'model_win_pct', 'best_pick', 'side', 'side_spread_at_pick', 'side_ml_at_pick', 'side_novig_at_pick', 'model_edge']
CLV_RES = CLV_COLS + ['close_source', 'side_spread_close', 'side_ml_close', 'side_novig_close', 'clv_pts', 'clv_prob', 'beat_close', 'final', 'side_result']
EXTRA = ['event_id', 'bowl', 'formula_total', 'market_total', 'total_lean']
BANDS = [('50–59%', 50, 60), ('60–69%', 60, 70), ('70–79%', 70, 80), ('80–89%', 80, 90), ('90%+', 90, 101)]
PAGES = 'https://kfarris85.github.io/dashboard/data/cfb/briefings/'
SUMMARY = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event='
RANKS = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/rankings'


def num(v):
    try:
        x = float(str(v).strip().replace('%', '').replace('+', ''))
        return None if x != x else x
    except (TypeError, ValueError):
        return None


def yes(v): return str(v).strip().lower() in ('true', '1', 'yes', '★')
def g_(v): return '' if v is None else f'{v:g}'
def f1(v): return '' if v is None else f'{v:.1f}'
def wl(rows, col): return [sum(1 for r in rows if r.get(col) == s) for s in ('✓', '✗')]
def X(v): return f'{v[0]}–{v[1]}'


def novig(a, b):
    a, b = num(a), num(b)
    if not a or not b: return None
    p = lambda m: 100 / (m + 100) if m > 0 else -m / (-m + 100)
    return 100 * p(a) / (p(a) + p(b))


def read(path):
    with open(path, encoding='utf-8-sig') as f: return list(csv.DictReader(f))


def write(path, rows, cols):
    with open(path, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction='ignore'); w.writeheader(); w.writerows(rows)


class Live:
    def __init__(self, w, d, test=False):
        self.w, self.D, self.test, self.notes, self.problems = w, d, test, [], []
        for s in ('picks', 'results', 'clv', 'briefings'): os.makedirs(os.path.join(d, s), exist_ok=True)
        self.files, self.clvf = w.ls(w.WEEKLY_PICKS), w.ls(CLV_FOLDER)
        sys.path.insert(0, w.SCR)
        from teams import Teams
        self.T = Teams(w.DATA, w.SEASON)

    def p(self, *a): return os.path.join(self.D, *a)
    def drive_csv(self, f): return list(csv.DictReader(self.w.dl(f).decode('utf-8-sig').splitlines()))

    # ---------- finished games (feed + ESPN) ----------
    def finals(self, extra):
        if hasattr(self, '_fin'): return self._fin
        out = []
        for y in (self.w.SEASON - 1, self.w.SEASON):
            s = pd.read_parquet(os.path.join(self.w.DATA, f'cfb_schedule_{y}.parquet')); s = s[s.status == 'STATUS_FINAL']
            b = pd.read_parquet(os.path.join(self.w.DATA, f'betting_{y}.parquet'))[['game_id', 'home_team_spread']].drop_duplicates('game_id')
            s = s.merge(b, on='game_id', how='left')
            d = pd.to_datetime(s.game_date, utc=True).dt.tz_convert('America/Chicago').dt.strftime('%Y-%m-%d')
            for dt, r in zip(d, s.itertuples()):
                out.append(dict(season=y, date=dt, away=int(r.away_id), home=int(r.home_id), a=int(r.away_score), h=int(r.home_score), id=str(r.game_id), close=num(r.home_team_spread)))
        have = {(x['away'], x['home'], x['date']) for x in out}
        for r in read(extra):
            k = (int(r['away']), int(r['home']), r['date'][:10])
            if k not in have and (k[1], k[0], k[2]) not in have:
                out.append(dict(season=self.w.SEASON, date=k[2], away=k[0], home=k[1], a=int(r['away_score']), h=int(r['home_score']), id='', close=None))
        self._fin = out
        return out

    def find_final(self, extra, away, home, day):
        """The game as (away score, home score, closing home spread, event id), turned round if the feed lists the teams the other way."""
        lim = datetime.fromisoformat(day)
        for x in self.finals(extra):
            if {x['away'], x['home']} == {away, home} and abs((datetime.fromisoformat(x['date']) - lim).days) <= 1:
                if x['home'] == home: return x['a'], x['h'], x['close'], x['id']
                return x['h'], x['a'], None if x['close'] is None else -x['close'], x['id']
        return None

    # ---------- formula total: season points for / against, 4 games of last season mixed in ----------
    def totals(self, extra):
        t = {}
        for x in self.finals(extra):
            for tm, pf, pa in ((x['away'], x['a'], x['h']), (x['home'], x['h'], x['a'])):
                e = t.setdefault((x['season'], tm), [0, 0, 0]); e[0] += 1; e[1] += pf; e[2] += pa

        def blend(tm):
            c, l = t.get((self.w.SEASON, tm)), t.get((self.w.SEASON - 1, tm))
            if not c and not l: return None
            if not l: return c[1] / c[0], c[2] / c[0]
            n, pf, pa = c or (0, 0, 0)
            return (pf + 4 * l[1] / l[0]) / (n + 4), (pa + 4 * l[2] / l[0]) / (n + 4)

        def game(away, home):
            a, h = blend(int(away)), blend(int(home))
            if not a or not h: return None
            he, ae = (h[0] + a[1]) / 2, (a[0] + h[1]) / 2
            return dict(a=a, h=h, ae=ae, he=he, ft=round(ae + he, 1))
        return game

    # ---------- week number: keeps counting from the last saved week ----------
    def week(self, first):
        sat = lambda d: d + timedelta(days=(5 - d.weekday()) % 7)
        seen, S = [], self.w.SEASON
        for f in self.files:
            m = re.match(rf'^{S} CFB Week (\d+) Picks \((\w{{3}} \d{{1,2}})\)', f['name'])
            if m: seen.append((int(m.group(1)), sat(self.w.ct_of(f['createdTime']).date())))
        for p in glob.glob(self.p('picks', f'{S}_wk*.csv')):
            m = re.search(r'_wk(\d+)\.csv$', p)
            if m: seen.append((int(m.group(1)), sat(datetime.fromisoformat(min(r['game_date'] for r in read(p))).date())))
        if not seen:
            j = self.w.get(self.w.ESPN + sat(first).strftime('%Y%m%d'))
            return int((j.get('week') or {}).get('number') or 1)
        n, d = max(seen)
        return n + max(0, (sat(first) - d).days // 7)

    def base(self, wk):
        """The week's saved picks: the repo file, or the first one the Claude task put in Drive."""
        p = self.p('picks', f'{self.w.SEASON}_wk{wk:02d}.csv')
        if os.path.exists(p): return read(p), 'repo'
        fs = [f for f in self.files if re.match(rf'^{self.w.SEASON} CFB Week {wk} Picks \(\w{{3}} \d{{1,2}}\) data\.csv$', f['name'])]
        if not fs: return None, None
        f = min(fs, key=lambda f: f['createdTime'])
        return self.drive_csv(f), f['name']

    # ---------- slate + picks ----------
    def slate(self, days, only=None):
        rows, info = [], {}
        for e in self.w.espn_days(days):
            c, h, a = self.w.comp(e); st = (c.get('status') or {}).get('type') or {}
            if not (h and a) or st.get('state') != 'pre': continue
            k = (int(a['team']['id']), int(h['team']['id']))
            if only is not None and k not in only: continue
            o = (c.get('odds') or [None])[0] or {}
            d = self.w.ct_of(e['date'])
            bowl = next((n.get('headline') for n in c.get('notes') or [] if n.get('headline')), '').replace('\u02bb', "'")
            info[k] = dict(event_id=str(e['id']), bowl=bowl, market=num(o.get('overUnder')), src=((o.get('provider') or {}).get('name') or 'ESPN'))
            rows.append((e['date'], dict(game_date=d.strftime('%Y-%m-%d'), kickoff=self.w.kick(d), away=k[0], home=k[1], neutral=int(bool(c.get('neutralSite'))),
                         away_ml=self.w.side_ml(o, 'away'), home_ml=self.w.side_ml(o, 'home'), home_spread=self.w.home_spread(o, h['team'].get('abbreviation', '')))))
        path = os.path.join(self.w.OUT, 'live_slate.csv')
        write(path, [r for _, r in sorted(rows, key=lambda x: x[0])], ['game_date', 'kickoff', 'away', 'home', 'neutral', 'away_ml', 'home_ml', 'home_spread'])
        self.w.log(f'slate: {len(rows)} games')
        return path, info

    def qb_news(self):
        try: G = json.load(open(self.p('bowl_watch.json')))['games']
        except (OSError, ValueError, KeyError): return {}
        out = {}
        for eid, g in G.items():
            hs = [f"{i['team']}: {i['h']}" for i in g.get('items') or [] if i.get('kind') in ('portal', 'optout', 'injury')
                  and re.search(r'\bQB\b|quarterback', i['h'], re.I) and not re.search(r'return(s|ing) to', i['h'], re.I)]
            if hs: out[eid] = ' | '.join(hs[:2])
        return out

    def price(self, path, info, extra):
        w = self.w
        w.run(sys.executable, '-I', os.path.join(w.SCR, 'picks.py'), w.DATA, w.OUT, path)
        tot, news, rows = self.totals(extra), self.qb_news(), []
        for r in read(os.path.join(w.OUT, 'picks.csv')):
            k = (int(r['away_id']), int(r['home_id'])); i = info[k]; t = tot(*k); mt = i['market']
            d = None if t is None or mt is None else round(t['ft'] - mt, 1)
            r.update(event_id=i['event_id'], bowl=i['bowl'], formula_total='' if t is None else t['ft'], market_total=g_(mt), total_lean='—' if not d else 'Over' if d > 0 else 'Under')
            r['_src'], r['_t'] = i['src'], t
            if i['bowl']: r['why'] = f"[{i['bowl']}] {r['why']}"
            if i['event_id'] in news: r['why'] += f" QB NEWS (ESPN headline, not checked): {news[i['event_id']]}. The ratings may not know."
            if num(r['home_spread']) is None: self.notes.append(f"no line yet: {r['away']} @ {r['home']}")
            rows.append(r)
        return rows

    def save_picks(self, rows, wk, upd=False):
        path = self.p('picks', f"{self.w.SEASON}_wk{wk:02d}{'_upd' if upd else ''}.csv")
        keep = []
        if os.path.exists(path):   # a second run the same week never touches games that have kicked off
            new = {(r['away_id'], r['home_id']) for r in rows}
            keep = [r for r in read(path) if (r['away_id'], r['home_id']) not in new]
        cols = [c for c in rows[0] if not c.startswith('_') and c not in EXTRA] + EXTRA
        write(path, keep + rows, cols)
        self.w.log(f'saved {os.path.relpath(path, self.D)}: {len(rows)} games' + (f' + {len(keep)} already started' if keep else ''))

    # ---------- line-movement log ----------
    def clv_rows(self, rows, run, cap=None, src=None):
        out = []
        for r in rows:
            sp = num(r['home_spread'])
            if sp is None: continue
            m = num(r['proj_margin']) * (1 if r['pick_id'] == r['home_id'] else -1); e = round(m + sp, 1)
            if e == 0: continue
            home = e > 0; sml, oml = (r['home_ml'], r['away_ml']) if home else (r['away_ml'], r['home_ml'])
            out.append({'league': 'NCAAF', 'season': self.w.SEASON, 'game_key': f"{r['game_date']}_{r['away']}_{r['home']}", 'game_date': r['game_date'], 'kickoff_ct': r['kickoff'],
                        'away': r['away'], 'home': r['home'], 'run': run, 'captured_at_ct': cap or datetime.now(self.w.CT).strftime('%Y-%m-%d %H:%M'),
                        'line_source': src or f"ESPN ({r.get('_src', 'ESPN')})", 'model_pick': r['pick'], 'model_win_pct': f1(100 * num(r['model_wp'])),
                        'best_pick': '★' if run == 'Thu' and yes(r['best_pick']) else '', 'side': r['home'] if home else r['away'], 'side_spread_at_pick': g_(sp if home else -sp),
                        'side_ml_at_pick': g_(num(sml)), 'side_novig_at_pick': f1(novig(sml, oml)), 'model_edge': f1(abs(e))})
        return out

    def log_clv(self, rows, run):
        out = self.clv_rows(rows, run)
        p = self.p('clv', f"picks_{self.w.TODAY}{'_sunopen' if run == 'Sun open' else ''}.csv")
        write(p, out, CLV_COLS); self.w.log(f'line log: {len(out)} games -> {os.path.basename(p)}')
        return out

    def close_row(self, r, extra):
        """r + how it closed, or None if the game isn't final."""
        a, h = self.T.resolve(r['away']), self.T.resolve(r['home'])
        f = self.find_final(extra, a, h, r['game_date'])
        if not f: return None
        sa, sh, close, eid = f; src = 'cfbfastR closing line'; home = r['side'] == r['home']
        if close is None and eid:
            pc = ((self.w.get(SUMMARY + eid) or {}).get('pickcenter') or [None])[0]
            v = self.w.home_spread(pc, self.T.abbr(h)) if pc else ''
            close, src = (v, 'ESPN summary') if v != '' else (None, '')
        at = num(r['side_spread_at_pick']); mv = ((sh - sa) if home else (sa - sh)) + at
        x = dict(r, final=f'{self.T.abbr(a)} {sa}–{self.T.abbr(h)} {sh}', side_result='P' if mv == 0 else '✓' if mv > 0 else '✗')
        if close is not None:
            c = close if home else -close; v = round(at - c, 1)
            x.update(close_source=src, side_spread_close=f'{c:.1f}', clv_pts=f'{v:.1f}', beat_close='✓' if v > 0 else '=' if v == 0 else '✗')
        return x

    def grade_clv(self, extra):
        S, done, todo = self.w.SEASON, [], []
        names = {f['name'] for f in self.clvf}
        for f in self.clvf:
            m = re.fullmatch(r'NCAAF CLV Picks \((\d{4}-\d{2}-\d{2})( Sun open)?\) data\.csv', f['name'])
            if m and f['name'].replace('Picks', 'Results') not in names: todo.append((m.group(1) + ('_sunopen' if m.group(2) else ''), lambda f=f: self.drive_csv(f)))
        for p in glob.glob(self.p('clv', 'picks_*.csv')): todo.append((os.path.basename(p)[6:-4], lambda p=p: read(p)))
        for tag, get in sorted(todo, key=lambda x: x[0]):
            rp = self.p('clv', f'results_{tag}.csv')
            if os.path.exists(rp): continue
            rows = get()
            if not rows or str(rows[0]['season']) != str(S): continue
            res = [self.close_row(r, extra) for r in rows]
            old = (self.w.TODAY - datetime.fromisoformat(tag[:10]).date()).days > 13   # a postponed game can't hold a file up for good
            if None in res and not old: continue
            res = [r for r in res if r]
            write(rp, res, CLV_RES); done.append(tag); self.w.log(f'line log graded: {tag}, {len(res)} games')
        return done

    def clv_all(self, sun):
        S, rows = str(self.w.SEASON), {}
        for f in self.clvf:
            if re.fullmatch(r'NCAAF CLV Results \(\d{4}-\d{2}-\d{2}' + (' Sun open' if sun else '') + r'\) data\.csv', f['name']):
                for r in self.drive_csv(f): rows[(f['name'][19:29], r['game_key'])] = r
        for p in glob.glob(self.p('clv', 'results_*.csv')):
            if p.endswith('_sunopen.csv') == sun:
                for r in read(p): rows[(os.path.basename(p)[8:18], r['game_key'])] = r
        rows = [r for r in rows.values() if str(r['season']) == S]

        def s(xs):
            g = [r for r in xs if num(r.get('clv_pts')) is not None]; b, l = wl(g, 'beat_close')
            return dict(n=len(g), beat=b, lost=l, flat=len(g) - b - l, avg=round(sum(num(r['clv_pts']) for r in g) / len(g), 2) if g else None, side=wl(g, 'side_result'))
        cut = 7 if sun else 3
        return dict(s(rows), edge=dict(s([r for r in rows if (num(r['model_edge']) or 0) >= cut]), min=cut))

    @staticmethod
    def clv_line(c):
        if not c['n'] or not c['beat'] + c['lost']: return 'nothing graded yet'
        return f"{c['n']} graded · beat the close {100 * c['beat'] / (c['beat'] + c['lost']):.0f}% · avg {c['avg']:+.2f} pts · at our number {X(c['side'])}"

    # ---------- grading + record ----------
    def grade_file(self, rows, out, extra):
        src = os.path.join(self.w.OUT, 'to_grade.csv'); write(src, rows, list(rows[0]))
        self.w.run(sys.executable, '-I', os.path.join(self.w.SCR, 'grade.py'), self.w.DATA, self.w.SEASON, src, out, extra)
        return read(out)

    def results(self):
        out = {}
        for f in self.files:
            m = re.match(rf'^{self.w.SEASON} CFB Week (\d+) Results data\.csv$', f['name'])
            if m: out.setdefault(int(m.group(1)), f)
        out = {k: self.drive_csv(f) for k, f in out.items()}
        for p in glob.glob(self.p('results', f'{self.w.SEASON}_wk*.csv')): out[int(re.search(r'_wk(\d+)', p).group(1))] = read(p)
        return out

    def grade(self, extra):
        """Grade every saved week that is over and has no results yet; finish weeks that had games not final."""
        S, res, new = self.w.SEASON, self.results(), []
        weeks = {int(m.group(1)) for f in self.files for m in [re.match(rf'^{S} CFB Week (\d+) Picks \(.*\) data\.csv$', f['name'])] if m}
        weeks |= {int(m.group(1)) for p in glob.glob(self.p('picks', f'{S}_wk*.csv')) for m in [re.search(r'_wk(\d+)\.csv$', p)] if m}
        for wk in sorted(weeks):
            path = self.p('results', f'{S}_wk{wk:02d}.csv')
            if wk in res and not (os.path.exists(path) and any(not r['result'] for r in res[wk])): continue
            rows, src = self.base(wk)
            if not rows or max(r['game_date'] for r in rows) >= str(self.w.TODAY): continue
            res[wk] = self.grade_file(rows, path, extra); new.append(wk)
            left = [f"{r['away']} @ {r['home']}" for r in res[wk] if not r['result']]
            if left: self.notes.append(f"week {wk}, no final yet: {', '.join(left)}")
        return res, new

    def record(self, res):
        allr = [dict(r, _w=k) for k, rs in sorted(res.items()) for r in rs]; last = max(res) if res else None
        three = lambda rs: dict(all=wl(rs, 'result'), best=wl([r for r in rs if r['best_pick'] == '★'], 'result'), ats=wl(rs, 'ats'))
        L = [r for r in allr if r['_w'] == last]
        bands = {b: wl([r for r in allr if lo <= 100 * (num(r['model_wp']) or 0) < hi], 'result') for b, lo, hi in BANDS}
        rec = dict(season=self.w.SEASON, updated=datetime.now(self.w.CT).strftime('%Y-%m-%d %H:%M CT'), since=min(res) if res else None, total=three(allr),
                   last=dict(week=last, **three(L)), bands=bands, clv=dict(thu=self.clv_all(False), sun=self.clv_all(True)), note='Saved picks only. Stats, not betting advice.')
        json.dump(rec, open(self.p('record.json'), 'w'), indent=1, ensure_ascii=False)
        return rec, allr

    # ---------- PDF: report.py + pick record page + totals page ----------
    def pdf(self, rows, wk, rec, allr):
        w = self.w; label = f'Week {wk}'
        try: w.run(sys.executable, '-I', os.path.join(w.SCR, 'players.py'), w.DATA, w.OUT, w.SEASON)
        except Exception as e: self.notes.append(f'no Top Players page: {e}')
        name = {r['id']: r['team'] for r in read(os.path.join(w.OUT, 'ratings.csv'))}; ap = {}
        try:
            poll = next((p for p in w.get(RANKS).get('rankings') or [] if p.get('type') == 'ap'), {})
            ap = {name[str(t['team']['id'])]: t['current'] for t in poll.get('ranks') or [] if str(t['team']['id']) in name}
        except Exception as e: self.notes.append(f'no AP poll: {e}')
        json.dump(ap, open(os.path.join(w.OUT, 'ap.json'), 'w'))
        write(os.path.join(w.OUT, 'picks.csv'), rows, [c for c in rows[0] if not c.startswith('_')])
        r5 = os.path.join(w.OUT, 'record5.json'); t, l = rec['total'], rec['last']
        json.dump(dict(last_label=f"Week {l['week']}", last_all=l['all'], last_best=l['best'], last_ats=l['ats'], season_all=t['all'], season_best=t['best'], season_ats=t['ats'], since=f"Week {rec['since']}"), open(r5, 'w'))
        a, b = os.path.join(w.OUT, 'main.pdf'), os.path.join(w.OUT, 'extra.pdf')
        w.run(sys.executable, '-I', os.path.join(w.SCR, 'report.py'), w.OUT, w.SCR, os.path.join(w.OUT, 'ap.json'), a, label, 'Through games of ' + (w.TODAY - timedelta(days=1)).strftime('%a %b %d, %Y'), r5)
        self.extra_pages(b, rows, rec, allr)
        from pypdf import PdfReader, PdfWriter
        fn = f'NCAA_Week{wk}_{w.TODAY}.pdf'; o = PdfWriter()
        for f in (a, b):
            for pg in PdfReader(f).pages: o.add_page(pg)
        o.write(self.p('briefings', fn)); w.log(f'briefing: {fn}, {len(o.pages)} pages, AP teams {len(ap)}')
        return fn

    def extra_pages(self, path, rows, rec, allr):
        from reportlab.lib.pagesizes import letter, landscape
        from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, PageBreak
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.lib import colors
        ss = getSampleStyleSheet(); H, P = ss['Heading2'], ss['BodyText']; P.fontSize, P.leading = 8, 10
        ST = TableStyle([('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1F2A44')), ('TEXTCOLOR', (0, 0), (-1, 0), colors.white), ('FONTSIZE', (0, 0), (-1, -1), 9),
                         ('GRID', (0, 0), (-1, -1), .4, colors.HexColor('#d1d5db')), ('ALIGN', (1, 0), (-1, -1), 'CENTER'), ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f3f4f6')])])
        gr = [(100 * num(r['model_wp']), r['result'] == '✓', r['best_pick'] == '★', r['_w']) for r in allr if r['result'] in ('✓', '✗') and num(r['model_wp']) is not None]

        def line(lab, xs):
            if not xs: return [lab, '0', '—', '—', '—', '—']
            n = len(xs); k = sum(x[1] for x in xs); avg = sum(x[0] for x in xs) / n
            return [lab, n, f'{k}–{n - k}', f'{100 * k / n:.0f}%', f'{avg:.0f}%', f'{100 * k / n - avg:+.0f}']
        t = [['Win % range', 'Picks', 'W–L', 'Hit %', 'Avg model %', 'Gap (pts)']] + [line(b, [x for x in gr if lo <= x[0] < hi]) for b, lo, hi in BANDS]
        t += [line('All picks', gr), line('Best Picks', [x for x in gr if x[2]])]
        L = [x for x in gr if x[3] == rec['last']['week']]
        t2 = [['Win % range', 'W–L']] + [[b, line(b, [x for x in L if lo <= x[0] < hi])[2]] for b, lo, hi in BANDS]
        els = [Paragraph(f'Pick Record by Win % Range — {self.w.SEASON} saved picks', H), Table(t, style=ST, colWidths=[110, 60, 70, 60, 80, 70]), Spacer(1, 12),
               Paragraph(f"Last week (Week {rec['last']['week']})", ss['Heading3']), Table(t2, style=ST, colWidths=[110, 70]), Spacer(1, 10),
               Paragraph(f"Saved picks from Week {rec['since']} on. A well-calibrated model wins about as often as its win % says; with 30+ picks in a range, a gap below −5 pts means it is overconfident there. Small samples swing a lot.", P),
               PageBreak(), Paragraph('Projected Totals (season PPG/PA formula)', H)]
        t = [['Kickoff', 'Game', 'Away PPG/PA', 'Home PPG/PA', 'Away exp', 'Home exp', 'Formula Total', 'Market', 'Diff', 'Lean']]
        for r in rows:
            f, mt = r['_t'], num(r['market_total'])
            t.append([r['kickoff'], f"{r['away_abbr']} @ {r['home_abbr']}"] + (['—'] * 8 if not f else [f"{f['a'][0]:.1f} / {f['a'][1]:.1f}", f"{f['h'][0]:.1f} / {f['h'][1]:.1f}", f"{f['ae']:.1f}", f"{f['he']:.1f}",
                     f"{f['ft']:.1f}", '—' if mt is None else f'{mt:g}', '—' if mt is None else f"{f['ft'] - mt:+.1f}", r['total_lean']]))
        els += [Table(t, style=ST, repeatRows=1), Spacer(1, 8), Paragraph('Simple average formula, informational only (FCS games count in the averages). Backtest (Oct 25, 2026): less accurate than the closing total (2026: 12.7 vs 12.1 pts average miss); O/U leans hit 50–52%, break-even 52.4%.', P)]
        SimpleDocTemplate(path, pagesize=landscape(letter), leftMargin=36, rightMargin=36, topMargin=30, bottomMargin=30).build(els)

    # ---------- phone ----------
    def phone(self, title, lines, click=None):
        body = '\n'.join(lines + ([''] + ['⚠ ' + n for n in self.problems + self.notes[:4]] if self.problems or self.notes else []))
        while len(body.encode()) > 3900: body = body[:-60] + '…'
        topic = os.environ.get('NTFY_TOPIC')
        if self.test or not topic: self.w.log(f'\n--- phone summary (not sent) ---\n{title}\n{body}'); return
        try:
            urllib.request.urlopen(urllib.request.Request(f'https://ntfy.sh/{topic}', data=body.encode(), headers={'Title': title.encode('ascii', 'ignore').decode(), 'Tags': 'football',
                                   'Click': click or 'https://kfarris85.github.io/dashboard/'}), timeout=20)
        except Exception as e: self.w.log('ntfy failed:', e)

    def rec_lines(self, rec, new):
        t, l, c = rec['total'], rec['last'], rec['clv']['thu']
        return ([f"Week {l['week']}: {X(l['all'])}, ★ {X(l['best'])}, spread {X(l['ats'])}"] if l['week'] in new else []) + [
            f"Season (since Wk {rec['since']}): {X(t['all'])}, ★ {X(t['best'])}, spread {X(t['ats'])}",
            'By win %: ' + ' · '.join(f'{b} {X(v)}' for b, v in rec['bands'].items() if sum(v)), 'Line moves: ' + self.clv_line(c),
            f"  3+ pts off the line: {self.clv_line(c['edge'])}"]

    # ---------- the three runs ----------
    def go(self, run, extra):
        res, new = self.grade(extra); self.grade_clv(extra); rec, allr = self.record(res)
        if run == 'reprice':
            done = sorted(int(m.group(1)) for p in [f['name'] for f in self.files] + glob.glob(self.p('picks', '*.csv')) for m in [re.search(rf'{self.w.SEASON}(?: CFB Week |_wk)(\d+)(?: Picks \(.*\) data)?\.csv$', p)] if m)
            wk = done[-1]; rows, src = self.base(wk)
            path, info = self.slate(range(0, 8), {(int(r['away_id']), int(r['home_id'])) for r in rows})
            if not info: self.w.log('every game this week has started: nothing to re-price'); return rec
            old = {(r['away_id'], r['home_id']): r for r in rows}; rows = self.price(path, info, extra); self.save_picks(rows, wk, upd=True)
            ch = []
            for r in rows:
                o = old[(r['away_id'], r['home_id'])]
                if o['pick'] != r['pick'] or o['line'] != r['line'] or yes(o['best_pick']) != yes(r['best_pick']):
                    ch.append(f"{r['away']} @ {r['home']}: {o['pick']} {100 * num(o['model_wp']):.0f}% ({o['line']}) → {r['pick']} {100 * num(r['model_wp']):.0f}% ({r['line']}){' ★' if yes(r['best_pick']) else ''}")
            self.phone(f'College football Week {wk}: {len(rows)} games re-priced', (ch or ['No lines or picks changed.']) + ['', 'The original picks are still the ones graded.'])
            return rec
        path, info = self.slate(range(1, 8) if run == 'sun' else range(0, 7))
        if not info:
            self.w.log('no college football games in the window')
            if new: self.phone('College football: no games left to price', self.rec_lines(rec, new))
            return rec
        rows = self.price(path, info, extra)
        if run == 'sun':
            log = self.log_clv(rows, 'Sun open'); c = rec['clv']['sun']
            big = sorted([r for r in log if num(r['model_edge']) >= 7], key=lambda r: -num(r['model_edge']))
            L = ['7+ pts off the opening line:'] + ([f"{r['away']} @ {r['home']} ({r['kickoff_ct']}): {r['side']} {num(r['side_spread_at_pick']):+g}, {r['model_edge']} pts" for r in big] or ['none'])
            L += [f"{sum(5 <= num(r['model_edge']) < 7 for r in log)} more at 5–7 pts", '', 'Openers so far: ' + self.clv_line(c), f"  7+ pts off: {self.clv_line(c['edge'])}",
                  '2023–26 test: 7+ pt gaps went 174–130 at the opener, about 50% at the close.', 'Stats only, not betting advice.']
            self.phone(f'College football openers: {len(log)} games, {len(big)} at 7+ pts', L); return rec
        wk = self.week(datetime.fromisoformat(min(r['game_date'] for r in rows)).date())
        self.save_picks(rows, wk); self.log_clv(rows, 'Thu')
        fn = self.pdf(rows, wk, rec, allr)
        best = [r for r in rows if yes(r['best_pick'])]
        show = rows if len(rows) <= 26 else [r for r in rows if yes(r['best_pick']) or min(num(r['away_rank']) or 999, num(r['home_rank']) or 999) <= 25]
        L = ['Best Picks: ' + (', '.join(f"{r['pick']} {100 * num(r['model_wp']):.0f}% (Vegas {100 * num(r['vegas_wp']):.0f}%)" for r in best) or 'none')]
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import market_layer as ML
        def sh(r):      # what the dashboard shows: the Vegas favorite when the model goes against it
            v = num(r['vegas_wp']); a, w, t = ML.shown(r['pick'], r['away'], r['home'], 100 * num(r['model_wp']), None if v is None else 100 * v); return f'{a} {float(w):.0f}%{t}'
        L += [f"{r['kickoff']} {r['away']} @ {r['home']} → {sh(r)}{' ★' if yes(r['best_pick']) else ''} · {r['line']}{' · QB news' if 'QB NEWS' in r['why'] else ''}" for r in show]
        if len(show) < len(rows): L.append(f'+ {len(rows) - len(show)} more on the dashboard')
        self.phone(f"College football Week {wk}: {len(rows)} games, {len(best)} best pick{'s' * (len(best) != 1)}", L + [''] + self.rec_lines(rec, new) + ['', f'PDF: {PAGES}{fn}', 'Stats only, not betting advice.'], PAGES + fn)
        return rec

    # ---------- test: redo what the Claude tasks saved in Drive and compare ----------
    def check(self, extra):
        bad = 0; log = self.w.log

        def cmp(label, mine, theirs, key, cols):
            nonlocal bad
            T_ = {key(r): r for r in theirs}; M_ = {key(r): r for r in mine}; d = []
            for k, t in T_.items():
                m = M_.get(k)
                if not m: d.append(f'{k}: missing'); continue
                for c in cols:
                    a, b = str(m.get(c, '') or '').strip(), str(t.get(c, '') or '').strip(); na, nb = num(a), num(b)
                    if not (abs(na - nb) < (.11 if c == 'model_edge' else .051) if na is not None and nb is not None else a == b): d.append(f'{k} {c}: {a!r} vs {b!r}')
            d += [f'{k}: extra' for k in M_ if k not in T_]
            bad += bool(d); log(f"CHECK {label}: {len(T_)} rows, {'all match' if not d else str(len(d)) + ' differences'}"); [log('   ', x) for x in d[:12]]
        by = {f['name']: f for f in self.files}; cl = {f['name']: f for f in self.clvf}; S = self.w.SEASON
        for wk in sorted({int(m.group(1)) for n in by for m in [re.match(rf'^{S} CFB Week (\d+) Results data\.csv$', n)] if m})[-3:]:
            mine = self.grade_file(self.base(wk)[0], os.path.join(self.w.OUT, 'chk.csv'), extra)
            cmp(f'week {wk} grades', mine, self.drive_csv(by[f'{S} CFB Week {wk} Results data.csv']), lambda r: (r['away'], r['home']), ['pick', 'model_wp', 'best_pick', 'final', 'result', 'ats'])
        for n in sorted(n for n in cl if n.startswith('NCAAF CLV Results (2'))[-5:]:
            mine = [x for x in (self.close_row(r, extra) for r in self.drive_csv(cl[n.replace('Results', 'Picks')])) if x]
            cmp(n, mine, self.drive_csv(cl[n]), lambda r: r['game_key'], ['side_spread_close', 'clv_pts', 'beat_close', 'final', 'side_result'])
        f = self.w.claude_sheet(); rows = self.drive_csv(f); day = self.w.ct_of(f['createdTime']).date()
        n = f'NCAAF CLV Picks ({day}) data.csv'
        if n in cl: cmp(n, self.clv_rows(rows, 'Thu'), self.drive_csv(cl[n]), lambda r: r['game_key'], ['side', 'side_spread_at_pick', 'side_ml_at_pick', 'side_novig_at_pick', 'model_edge', 'model_pick', 'model_win_pct'])
        sh = by[f['name'][:-9]]; r = self.w.S.get(f"{self.w.DRIVE}/{sh['id']}/export", params={'mimeType': 'text/csv'}); r.raise_for_status()
        tot = self.totals(extra); ids = {(x['away'], x['home']): (x['away_id'], x['home_id']) for x in rows}
        th = [x for x in csv.DictReader(r.content.decode('utf-8-sig').splitlines()) if x.get('Away')]
        cmp('formula totals', [dict(x, **{'Formula Total': tot(*ids[(x['Away'], x['Home'])])['ft']}) for x in th], th, lambda r: (r['Away'], r['Home']), ['Formula Total'])
        wk = int(re.search(r'Week (\d+)', f['name']).group(1)); mine = self.week(datetime.fromisoformat(min(x['game_date'] for x in rows)).date())
        log(f'CHECK week number: {mine} vs {wk}'); bad += mine != wk
        log(f'=== {bad} checks with differences ===')
        return bad
