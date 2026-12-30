const moneyFormatter=new Intl.NumberFormat('he-IL',{style:'currency',currency:'ILS',maximumFractionDigits:0});
export const money = n => moneyFormatter.format(n);
export function invest({initial=0,monthly=0,years=20,rate=6,assetFee,depositFee=0,feesEnabled=true,fee=.5,tax=25,taxEnabled=true,rowInterval=12}) {
 // The initial balance is already invested. Deposit fees apply to new monthly payments.
 const annualAssetFee=feesEnabled?(assetFee??fee):0;
 const contributionFee=feesEnabled?depositFee:0;
 const taxRate=taxEnabled?tax:0;
 const hasFees=annualAssetFee>0||contributionFee>0;
 // Quoted annual asset fee is prorated monthly, not treated as an effective annual loss.
 // Return and asset fee apply before each end-of-month contribution.
 const months=Math.round(years*12),growth=(1+rate/100)**(1/12),cost=1-annualAssetFee/1200;
 let gross=initial,balance=initial,paid=initial,assetFees=0,depositFees=0;
 const rows=[{year:0,paid,gross,balance,net:initial,tax:0,fees:0,assetFees:0,depositFees:0}];
 for(let m=1;m<=months;m++) {
  gross=gross*growth+monthly;
  const assetCharge=balance*growth*(1-cost),depositCharge=monthly*contributionFee/100;
  assetFees+=assetCharge;depositFees+=depositCharge;
  balance=balance*growth*cost+monthly-depositCharge;paid+=monthly;
  if(m%rowInterval===0||m===months){const t=Math.max(0,balance-paid)*taxRate/100;rows.push({year:m/12,paid,gross,balance,net:balance-t,tax:t,fees:assetFees+depositFees,assetFees,depositFees});}
 }
 const t=Math.max(0,balance-paid)*taxRate/100;
 return {gross,balance,paid,assetFees,depositFees,fees:assetFees+depositFees,tax:t,net:balance-t,profit:balance-paid,hasFees,rows};
}
export function requiredSaving(target,params){
 if(invest({...params,monthly:0}).net>=target)return 0;
 if(params.feesEnabled!==false&&params.depositFee>=100)return Infinity;
 let lo=0,hi=Math.max(1,target);
 for(let i=0;i<40&&invest({...params,monthly:hi}).net<target;i++)hi*=2;
 if(invest({...params,monthly:hi}).net<target)return Infinity;
 for(let i=0;i<65;i++){const m=lo+(hi-lo)/2;if(invest({...params,monthly:m}).net<target)lo=m;else hi=m;}
 return hi;
}
// Proportional gain allocation is a planning assumption, not security-lot tax accounting.
export function retirementIncome(balance,paid,withdrawal,tax=25,taxEnabled=true){
 const gainShare=balance>0?Math.max(0,balance-paid)/balance:0;
 const retention=1-(taxEnabled?tax/100:0)*gainShare;
 const monthlyGross=balance*withdrawal/100/12;
 return {monthlyGross,monthlyTax:monthlyGross*(1-retention),monthlyIncome:monthlyGross*retention,retention};
}
export function freedom(p){
 const target=p.income*12/(p.withdrawal/100),years=p.targetAge-p.age;
 const result=invest({...p,years});
 const income=retirementIncome(result.balance,result.paid,p.withdrawal,p.tax,p.taxEnabled);
 const projection=invest({...p,years:Math.max(0,120-p.age),rowInterval:1});
 const reachedRow=projection.rows.find(row=>retirementIncome(row.balance,row.paid,p.withdrawal,p.tax,p.taxEnabled).monthlyIncome+1e-8>=p.income);
 const reachedMonths=reachedRow?Math.round(reachedRow.year*12):null;
 const reached=reachedMonths===null?null:p.age+reachedMonths/12;
 const endMonth=Math.max(Math.round(years*12),reachedMonths??Math.round((120-p.age)*12));
 const projectionRows=projection.rows.filter(row=>{
  const m=Math.round(row.year*12);return m<=endMonth&&(m%12===0||m===endMonth||m===reachedMonths||m===Math.round(years*12));
 }).map(row=>{const flow=retirementIncome(row.balance,row.paid,p.withdrawal,p.tax,p.taxEnabled);return {...row,age:p.age+row.year,requiredCapital:target/flow.retention,monthlyIncome:flow.monthlyIncome};});
 return {...result,target,reached,reachedMonths,required:requiredSaving(target,{...p,years}),...income,requiredCapital:target/income.retention,projectionRows};
}
export function payment(principal,monthlyRate,months){
 if(!months)return principal;
 if(monthlyRate===0)return principal/months;
 return principal*monthlyRate/-Math.expm1(-months*Math.log1p(monthlyRate));
}
export function loan({amount,years,rate=8,rateType='nominal',method='spitzer',inflation=0,setup=0,monthlyFee=0,reset=12,change=0,variable=false}){
 const n=Math.round(years*12);let balance=amount,totalInterest=0,totalIndex=0,total=setup,rows=[],max=0,first=0;
 for(let m=1;m<=n;m++){const annual=rate+(variable?Math.floor((m-1)/reset)*change:0);const r=rateType==='effective'?Math.expm1(Math.log1p(annual/100)/12):annual/1200;
 const index=balance*((1+inflation/100)**(1/12)-1);balance+=index;totalIndex+=index;const interest=balance*r;
 let principal;
 if(m===n)principal=balance;
 else if(method==='equal')principal=Math.min(balance,amount/n*(1+inflation/100)**(m/12));
 else if(method==='balloon')principal=0;
 else principal=payment(balance,r,n-m+1)-interest;
 balance=Math.max(0,balance-principal);
 const due=principal+interest+monthlyFee;total+=due;totalInterest+=interest;max=Math.max(max,due);if(m===1)first=due;
 rows.push({month:m,payment:due,interest,principal,index,balance,total});}
 return {first,max,total,interest:totalInterest,index:totalIndex,fees:setup+n*monthlyFee,rows};
}
export function mortgage(p){const ltv={single:.75,replacement:.7,investment:.5}[p.buyer];const maximum=p.price*ltv;const need=Math.max(0,p.price-p.equity);const signing=p.price*p.upfront/100;
 const linked=Math.max(0,p.price-signing)*p.linkShare/100*((1+p.buildIndex/100)**p.delivery-1);
 // The mortgage is drawn at delivery, when the remaining price and bridge principal are due.
 const financingAtDelivery=Math.max(0,p.price-signing+linked+p.bridge);
 const amount=Math.min(maximum,need,financingAtDelivery);const equityGap=Math.max(0,need-maximum)+p.costs;
 const tracks=p.mix==='fixed'?[{share:1,rate:p.fixed,inflation:0}]:p.mix==='half'?[{share:.5,rate:p.fixed,inflation:0},{share:.5,rate:p.prime+p.spread,inflation:0}]:p.mix==='custom'?[{share:p.fixedShare/100,rate:p.fixed,inflation:0},{share:p.indexShare/100,rate:p.indexed,inflation:p.inflation},{share:1-(p.fixedShare+p.indexShare)/100,rate:p.prime+p.spread,inflation:0}]:[{share:1/3,rate:p.fixed,inflation:0},{share:1/3,rate:p.indexed,inflation:p.inflation},{share:1/3,rate:p.prime+p.spread,inflation:0}];
 const results=tracks.map(t=>loan({amount:amount*t.share,years:p.years,rate:t.rate,rateType:'effective',inflation:t.inflation}));
 const rows=results[0].rows.map((r,i)=>({month:r.month,payment:results.reduce((s,t)=>s+t.rows[i].payment,0),balance:results.reduce((s,t)=>s+t.rows[i].balance,0)}));
 const first=rows[0].payment,total=results.reduce((s,r)=>s+r.total,0);
 const bridge=loan({amount:p.bridge,years:p.delivery,rate:p.bridgeRate,method:'balloon'});const bridgeInterest=bridge.interest*(1-p.subsidy/100);
 const atDelivery=financingAtDelivery-amount;const ownAtSigning=Math.max(0,signing-p.bridge);const signingGap=Math.max(0,ownAtSigning-p.equity);const remainingEquity=Math.max(0,p.equity-ownAtSigning);const futureCash=invest({initial:remainingEquity,monthly:p.saving,years:p.delivery,rate:p.savingRate,fee:p.fee,assetFee:p.assetFee,depositFee:p.depositFee,feesEnabled:p.feesEnabled,tax:p.tax,taxEnabled:p.taxEnabled});
 return {amount,maximum,ltv,equityGap,signingGap,first,total,max:Math.max(...rows.map(r=>r.payment)),rows,signing,linked,atDelivery,bridgeInterest,bridgeDue:p.bridge,deliveryGap:Math.max(0,atDelivery+p.costs+bridgeInterest-futureCash.net),futureCash,ratio:first===0?0:first/Math.max(0,p.income-p.obligations)*100};}

// Legacy net-return scenarios and cash-fund scenarios share the target solver.
// Cash-fund returns are after fund fees; personal tax applies to real gains at redemption.
export function goalPlan({target=100000,initial=20000,years=3,rate=4,returnEnabled=true,inflation=0,tax=25,taxEnabled=true,taxBasis='real',goalModel='cash-v2'}={}){
 const months=Math.max(1,Math.round(years*12)),futureTarget=target*(1+inflation/100)**(months/12);
 const effectiveRate=returnEnabled?rate:0;
 const params={initial,years:months/12,rate:effectiveRate,tax:0,feesEnabled:false};
 function project(monthly,keepRows=false){
  if(goalModel!=='cash-v2')return invest({...params,monthly,rowInterval:keepRows?1:12});
  const growth=(1+effectiveRate/100)**(1/12),index=(1+inflation/100)**(1/12),taxRate=taxEnabled?tax/100:0;
  let balance=initial,paid=initial,indexedBasis=initial,levy=0;const rows=keepRows?[{year:0,paid,gross:balance,balance,net:balance,tax:0}]:[];
  for(let m=1;m<=months;m++){
   balance=balance*growth+monthly;indexedBasis=indexedBasis*index+monthly;paid+=monthly;
   levy=Math.max(0,balance-(taxBasis==='nominal'?paid:Math.max(paid,indexedBasis)))*taxRate;
   if(keepRows)rows.push({year:m/12,paid,gross:balance,balance,net:balance-levy,tax:levy});
  }
  return {gross:balance,balance,paid,net:balance-levy,tax:levy,fees:0,assetFees:0,depositFees:0,profit:balance-paid,rows};
 }
 let required=0;
 if(goalModel!=='cash-v2')required=requiredSaving(futureTarget,params);
 else if(project(0).net<futureTarget){
  let low=0,high=Math.max(1,futureTarget);
  for(let i=0;i<40&&project(high).net<futureTarget;i++)high*=2;
  for(let i=0;i<65;i++){const mid=low+(high-low)/2;if(project(mid).net<futureTarget)low=mid;else high=mid;}required=high;
 }
 let monthly=Number.isFinite(required)?Math.max(0,Math.ceil(required-1e-7)):Infinity;
 if(!Number.isFinite(monthly))return {target:futureTarget,targetToday:target,months,monthly,rows:[]};
 // Verify the rounded amount instead of relying on the solver's rounding tolerance.
 if(project(monthly).net<futureTarget)monthly+=1;
 const result=project(monthly,true);
 return {...result,target:futureTarget,targetToday:target,months,monthly,rows:result.rows.map(row=>({...row,month:Math.round(row.year*12),target:target*(1+inflation/100)**row.year}))};
}
