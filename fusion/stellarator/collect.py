import json,sys,os,glob
sys.path.insert(0,'/home/claude/phy-_sim_ai_improve_open/fusion/stellarator')
import numpy as np
from simsopt import load
from coils import surface, load_any
from peak import ratio
scan={r['file']:r for r in map(json.loads,open('/home/claude/coilscan.jsonl')) if 'file' in r}; al={r['file']:r for r in map(json.loads,open('/home/claude/alphas.jsonl'))}
out=[];geo={}
for f,r in sorted(scan.items()):
    bs=load_any('/home/claude/coilsets/'+f); s=surface(r['shape']); a,b=ratio(bs,s,.02)[0],ratio(bs,s,.04)[0]; q=(a-b)/(1/.02-1/.04)
    out.append(dict(id=f[:-5],shape=r['shape'],total=r['total_coils'],gap=round(r['gap'],4),spacing=round(r['spacing'],4),length=round(sum(r['lengths'])/len(r['lengths']),2),error=r['mean_error'],worstError=r['max_error'],lost=al[f]['lost'],particles=al[f]['particles'],peak=[round(b-q/.04,4),round(q,5)],current=round(ratio(bs,s,.03)[1])))
    geo[f[:-5]]=[[round(float(v),3) for v in p] for c in bs.coils for p in [c.curve.gamma()[::4].ravel()]]
from simsopt.geo import create_equally_spaced_curves
from simsopt.field import coils_via_symmetries,Current
surf={}
for sh,(nfp,a,n) in {'QA':(2,.168,4),'QH':(4,.125,5)}.items():
    geo[sh+'-round']=[[round(float(v),3) for v in c.curve.gamma()[::4].ravel()] for c in coils_via_symmetries(create_equally_spaced_curves(n,nfp,stellsym=True,R0=1.,R1=a+.3,order=6,numquadpoints=120),[Current(1e5)]*n,nfp,True)]
    s=surface(sh,96,32,'full torus'); surf[sh]=[round(float(v),3) for v in s.gamma().ravel()]
json.dump(out,open('/home/claude/phy-_sim_ai_improve_open/fusion/stellarator/magnets.json','w'),indent=1)
json.dump(dict(coils=geo,plasma=surf),open('/home/claude/phy-_sim_ai_improve_open/fusion/stellarator/shapes.json','w'),separators=(',',':'))
