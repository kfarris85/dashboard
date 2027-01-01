import csv,glob,json,urllib.request
O={}
for f in sorted(glob.glob('data/soccer/*/results/*.csv')):
    l={'epl':'eng.1','mls':'usa.1'}[f.split('/')[2]]
    for r in csv.DictReader(open(f)):
        i=r['Game ID'];o={}
        for n,u in(('sum',f'https://site.api.espn.com/apis/site/v2/sports/soccer/{l}/summary?event={i}'),('core',f'https://sports.core.api.espn.com/v2/sports/soccer/leagues/{l}/events/{i}/competitions/{i}/odds')):
            try:
                j=json.loads(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=30).read());o[n]=(j.get('pickcenter') or j.get('odds')) if n=='sum' else j.get('items')
            except Exception as e:o[n]=str(e)
        O[i]=o
json.dump(O,open('audit/soc.json','w'));print(len(O))
