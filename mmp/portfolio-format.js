// Formatting helpers shared by portfolio views; no financial calculations belong here.
export const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const numberFormatters=new Map();
export const number=(n,digits=2)=>{if(!numberFormatters.has(digits))numberFormatters.set(digits,new Intl.NumberFormat('en-US',{maximumFractionDigits:digits}));return numberFormatters.get(digits).format(n);};
export const riskPct=n=>!Number.isFinite(n)?'—':`<bdi>${number(n,2)}%</bdi>`;
export const pct=n=>!Number.isFinite(n)?'—':`<bdi>${number(n,4)}%</bdi>`;
export const returnPct=riskPct;
export const reviewDate=value=>value?String(value).split('-').reverse().join('.'):'טרם אומת';
