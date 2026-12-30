from dat import *
if not __debug__: raise RuntimeError('Run Python without -O to enable checks.')
assert Z.is_dir()
assert manifest['seed']==903 and manifest['version']=='F1'
out=ROOT/'output';out.mkdir(exist_ok=True)
def same(x,y):assert np.allclose(x,y,equal_nan=True,atol=1e-9,rtol=1.e-8),(x,y)
assert (len(M),len(T),len(Q),len(U))==(48,444,192,56)
assert all(g in nb['cells'][5]['source'] or g in ''.join(nb['cells'][5]['source']) for g in ['.05/len(H)','daily_stats','block=10,reps=4000'])
checks=[];results=[];costfilter=[]
for row in M.itertuples():
 def match(a):return a[(a.period==row.period)&(a.horizon==row.horizon)&(a.model==row.model)]
 for t in [T,Q]:
  x=match(t)
  same(x.n.sum(),row.n)
  for k in ['mae_pct','net34_pct','net50_pct','signed_gross_pct','up_forecast_pct','mean_realized_pct','mean_prediction_pct']:
   same(np.average(x[k],weights=x.n),getattr(row,k))
  same(np.sqrt(np.average(x.rmse_pct**2,weights=x.n)),row.rmse_pct)
  if row.active==row.n:same(np.average(x.direction_accuracy_pct,weights=x.n-x.flat_outcomes),row.direction_accuracy_pct)
 same(row.net34_pct,row.signed_gross_pct-.34*row.active/row.n)
 same(row.net50_pct,row.signed_gross_pct-.50*row.active/row.n)
 if row.model=='Boosted trees':
  band=B[(B.horizon==row.horizon)&(B.period==row.period)]
  same(band.n.sum(),row.n)
  same(np.average(band.net34_pct,weights=band.n),row.net34_pct)
  extreme=band[band.forecast_band_pct.isin(['[-inf, -0.5)','[-0.5, -0.34)','[0.34, 0.5)','[0.5, inf)'])]
  costfilter.append([row.period,row.horizon,extreme.n.sum(),np.average(extreme.net34_pct,weights=extreme.n)])
for j,h in enumerate(horizons):
 bands={}
 for k,phase in enumerate(['screen','reserved']):
  def pick(a):return a[(a.horizon==h)&(a.period==phase)]
  x=pick(D).sort_values('day').set_index('day').drop(columns=['horizon','period'])
  assert x.index.is_unique
  metrics=pick(M).set_index('model')
  u=pick(U).set_index('measure').loc[x.columns[1:]]
  same(x.n.sum(),pick(S).observed.iloc[0])
  same(x.n.sum(),metrics.n)
  same(x.iloc[:,1:].sum()/x.n.sum(),u.estimate)
  for name,r in metrics.drop('Boosted trees').iterrows():
   same(r.rmse_pct**2-metrics.loc['Boosted trees','rmse_pct']**2,u.loc['mse_gain_vs_'+name,'estimate'])
  for col in ['net34','net50']:same(metrics.loc['Boosted trees',col+'_pct'],u.loc[col,'estimate'])
  n=len(x);seed=903+100+j*2+k
  draws=np.random.default_rng(seed).integers(0,n,size=(4000,(n+9)//10))
  idx=((draws[:,:,None]+np.arange(10))%n).reshape(4000,-1)[:,:n]
  sums=x.to_numpy(dtype=float)[idx].sum(axis=1)
  quant=np.quantile(sums[:,1:]/sums[:,:1],[.025,.975,.0125],axis=0).T
  same(quant,u[['low95','high95','lower_onesided_98_75']])
  bands[phase]=u
  tree=metrics.loc['Boosted trees']
  best=metrics.rmse_pct.idxmin()
  results.append([phase,h,int(x.n.sum()),len(x),tree.direction_accuracy_pct,tree.rmse_pct,metrics.loc['Zero','rmse_pct'],best,tree.signed_gross_pct,tree.net34_pct,u.loc['net34','low95'],u.loc['net34','high95'],tree.net50_pct,tree.up_forecast_pct])
  checks.append([phase,h,len(x),int(x.n.sum()),'matched'])
 s=bands['screen'];r=bands['reserved']
 pred=s.index.str.startswith('mse_gain')
 flags=[(s.loc[pred,'estimate']>0).all(),(r.loc[pred,'estimate']>0).all(),(r.loc[pred,'lower_onesided_98_75']>0).all(),s.loc['net34','estimate']>0 and r.loc['net34','lower_onesided_98_75']>0 and r.loc['net50','estimate']>0,S[S.horizon==h].missing_pct.max()<=1]
 assert flags==G.loc[G.horizon==h,['beats_all_screen','beats_all_reserved','clears_uncertainty','clears_cost_check','coverage_check']].values[0].tolist()
 assert not flags[0] and not flags[1] and not flags[3]
df=pd.DataFrame(results,columns='window horizon forecasts dates accuracy_pct ML_RMSE zero_RMSE lowest_RMSE_model gross_pct net34_pct net34_low95 net34_high95 net50_pct upward_forecasts_pct'.split())
df.to_csv(out/'Horizon-audit.csv',index=False)
pd.DataFrame(costfilter,columns=['window','horizon','forecasts_in_outer_bands','net34_pct']).to_csv(out/'Large-forecasts.csv',index=False)
pd.DataFrame(checks,columns=['window','horizon','active_dates','forecasts','reconciliation']).to_csv(out/'Reconciliation.csv',index=False)
print(df.round(5).to_string(index=False))
print('All 48 model rows, 56 interval rows, cost checks, and four decisions verified')
