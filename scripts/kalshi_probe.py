"""One-off: list what Kalshi has open for each sports series (run on GitHub; Kalshi isn't reachable from Claude's sandbox)."""
import json, urllib.request, time
API = 'https://api.elections.kalshi.com/trade-api/v2'
def get(p):
    return json.load(urllib.request.urlopen(urllib.request.Request(API + p, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30))
for s in ['KXNBAGAME','KXNBASPREAD','KXNBATOTAL','KXNFLGAME','KXNFLSPREAD','KXNFLTOTAL','KXNHLGAME','KXNHLSPREAD','KXNHLTOTAL','KXMLBGAME',
          'KXNCAAFGAME','KXNCAAFSPREAD','KXNCAAFTOTAL','KXNCAAMBGAME','KXNCAAMBSPREAD','KXNCAAMBTOTAL','KXEPLGAME','KXEPLSPREAD','KXEPLTOTAL',
          'KXMLSGAME','KXUFCFIGHT','KXPGATOUR','KXPGATOP10']:
    try:
        d = get(f'/events?series_ticker={s}&status=open&with_nested_markets=true&limit=200')
        ev = d.get('events', [])
        print(f'== {s}: {len(ev)} open events')
        for e in ev[:2]:
            print('  EVENT', e.get('event_ticker'), '|', e.get('title'), '|', e.get('sub_title'))
            for m in (e.get('markets') or [])[:4]:
                print('    MKT', m.get('ticker'), '|', m.get('yes_sub_title'), '|', m.get('title'), '| bid', m.get('yes_bid_dollars', m.get('yes_bid')),
                      'ask', m.get('yes_ask_dollars', m.get('yes_ask')), 'last', m.get('last_price_dollars', m.get('last_price')), 'strike', m.get('floor_strike'), m.get('functional_strike'))
    except Exception as x:
        print(f'== {s}: ERROR {x}')
    time.sleep(0.3)
