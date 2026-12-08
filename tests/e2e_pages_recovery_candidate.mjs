// C18 獲利回復情境（recovery_scenario）前端呈現，用真實未發布 V3.0.32 Server 候選資料；登入在本機模擬，不連線上後端。
// node tests/e2e_pages_recovery_candidate.mjs <KuPei_Pages 路徑> <server_candidate 目錄> <BASE> <輸出 json>（SHOTS=<資料夾> 另存截圖）
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const [pages,server,base,out]=process.argv.slice(2);
const {chromium}=await import(pathToFileURL(path.join(pages,'node_modules/playwright/index.mjs')).href);
const {routeBackend,seedSession,CORS}=await import(pathToFileURL(path.join(pages,'tests/_kupei_test.mjs')).href);
const read=(name)=>JSON.parse(fs.readFileSync(path.join(server,name),'utf8'));
const delivery=read('delivery_manifest.json'),valuation=read('valuation.json'),summary=read('summary.json');
const manifest={run:delivery.run,details:summary.rows.map(r=>r[0]),hashes:Object.fromEntries(['summary','valuation','tr','nodes','vparams','help'].map(k=>[k,delivery.output_sha256[k+'.json']])),
  status_notes:{spec_current:'V3.0.32',sources:[]}};
const results=[],errors=[];
const must=(c,m)=>{if(!c)throw Error(m)};
const fmt=(p)=>{p=+p;const d=p>=1000?(Number.isInteger(p)?0:1):2;return p.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});};
const browser=await chromium.launch({headless:true});
async function context({viewport={width:1440,height:900},mutate}={}){
 const c=await browser.newContext({viewport});
 await c.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await routeBackend(c);
 await c.route('**/data/**',async r=>{
  if(!/^Bearer kps_/.test(r.request().headers().authorization||''))return r.fulfill({status:401,headers:CORS,body:'{}'});
  const u=new URL(r.request().url()).pathname;let value;
  if(u==='/data/manifest.json')value=manifest;
  else{const prefix='/data/'+delivery.run+'/';if(!u.startsWith(prefix))return r.fulfill({status:404,headers:CORS,body:'{}'});
   const rel=u.slice(prefix.length);if(!delivery.output_sha256[rel])return r.fulfill({status:404,headers:CORS,body:'{}'});
   value=read(rel);if(rel==='valuation.json'&&mutate)value=mutate(structuredClone(value));}
  return r.fulfill({status:200,headers:CORS,body:JSON.stringify(value)});
 });
 await c.route('**/api/market/latest*',r=>r.fulfill({status:200,headers:CORS,body:JSON.stringify({dates:{L:'2026-11-23',O:'2026-11-23'},source:'candidate-test',quotes:Object.fromEntries(Object.entries(valuation.companies).filter(([,v])=>v.price>0).map(([id,v])=>[id,[v.price,0,1]]))})}));
 await c.route(/\/api\/(reports|news|market\/intraday|store)/,route=>{
  const rq=route.request(),u=new URL(rq.url()).pathname;
  if(rq.method()==='OPTIONS')return route.fulfill({status:204,headers:CORS});
  if(u.startsWith('/api/store'))return route.fulfill({status:404,headers:CORS,body:JSON.stringify({error:{code:'NOT_FOUND',message:'nf'}})});
  const body=u.startsWith('/api/reports')?(u.endsWith('/requests')?{requests:[]}:{reports:[]}):u.startsWith('/api/news')?{items:[],fetchedAt:new Date().toISOString(),source:'google-news-rss'}:{phase:'CLOSED',stale:false,ttlSeconds:300,markets:{L:null,O:null},quotes:{}};
  return route.fulfill({status:200,headers:CORS,body:JSON.stringify(body)});
 });
 await seedSession(c);return c;
}
async function page(id,opt){
 const c=await context(opt),p=await c.newPage();
 p.on('pageerror',e=>errors.push(id+': '+e.message));p.on('dialog',d=>{errors.push(id+': dialog '+d.message());d.dismiss();});
 await p.goto(base+'#/stock/'+id+'/home');
 await p.waitForFunction(()=>document.getElementById('loading')?.hidden&&/估價基準日 \d/.test(document.getElementById('s-vbase')?.textContent||''),null,{timeout:60000});
 await p.waitForTimeout(300);
 const cells=async(sel)=>p.$$eval(sel+' > div',xs=>Object.fromEntries(xs.map(x=>[x.querySelector('.k').innerText.replace(/\s*⚠/,'').trim(),x.querySelector('.v').innerText.trim()])));
 return {c,p,val:await cells('#s-val'),rec:await cells('#s-rec'),hidden:await p.$eval('#s-reccard',e=>e.hidden),tag:await p.innerText('#s-rectag').catch(()=>''),note:await p.innerText('#s-recnote').catch(()=>''),flags:await p.innerText('#s-flags')};
}
async function check(name,fn){try{const n=await fn();results.push({name,status:'PASS',...(n?{note:n}:{})})}catch(e){results.push({name,status:'FAIL',error:e.message})}}
const S=id=>valuation.companies[id].recovery_scenario;
try{
 await check('1219 ordered ELIGIBLE: center/lower/upper shown in separate card; general valuation untouched',async()=>{
  const r=await page('1219'),s=S('1219');
  must(!r.hidden,'card hidden');must(r.tag==='非正式估價',r.tag);
  must(r.rec['正常化情境價']===fmt(s.center),JSON.stringify(r.rec));must(r.rec['情境下限']===fmt(s.lower)&&r.rec['情境上限']===fmt(s.upper),JSON.stringify(r.rec));
  must(r.rec['正常化 ROE']===(s.normalized_roe*100).toFixed(1)+'%',r.rec['正常化 ROE']);
  must(r.rec['排除最佳年度']===String(s.excluded_best_year),'best year');
  must(r.val['中心']==='—'&&r.val['安全邊際']==='—'&&r.val['下限']==='—'&&r.val['上限']==='—',JSON.stringify(r.val));
  must(r.note.includes('不計安全邊際')&&r.note.includes('不是目標價或買點'),r.note);
  must(!r.flags.includes('股價位置'),'price position leaked');
  /* CoKu 2026-12-08 核定：模型分支只放滑鼠提示，卡片文字不出現 */
  must(!/模型 [AB]|計算採|中心/.test(r.note),'model branch or 中心 wording on card: '+r.note);
  must(/^計算採模型 [AB]（/.test(await r.p.getAttribute('#s-recread','title')||''),'model branch tooltip missing');
  must(!Object.keys(r.rec).some(k=>/安全邊際|隱含成長/.test(k)),'MOS/growth key in scenario');
  await r.c.close();return JSON.stringify(r.rec);
 });
 await check('1218 inverted: no range, center only, inversion reason',async()=>{
  const r=await page('1218'),s=S('1218');must(s.range_ordered===false,'fixture');
  must(r.rec['正常化情境價']===fmt(s.center)&&r.rec['情境下限']==='不提供'&&r.rec['情境上限']==='不提供',JSON.stringify(r.rec));
  must(r.note.includes('次序異常，只提供情境價')&&r.note.includes('近五年有一個虧損年度'),r.note);await r.c.close();
 });
 await check('6276 missing bound: no range, missing-value note',async()=>{
  const r=await page('6276');must(r.rec['情境下限']==='不提供'&&r.rec['情境上限']==='不提供',JSON.stringify(r.rec));
  must(r.note.includes('有缺值')&&r.note.includes('無法計算上限'),r.note);await r.c.close();
 });
 await check('1213 NOT_APPLICABLE: reason only, no numbers',async()=>{
  const r=await page('1213');must(!r.hidden&&r.tag==='不適用'&&Object.keys(r.rec).length===0,r.tag+JSON.stringify(r.rec));
  must(r.note.includes('兩個以上虧損年度'),r.note);await r.c.close();
 });
 const na=Object.entries(valuation.companies).find(([,c])=>c.recovery_scenario?.eligibility==='NOT_ASSESSED')[0];
 await check('NOT_ASSESSED '+na+': reason only',async()=>{
  const r=await page(na);must(!r.hidden&&r.tag==='未評估'&&Object.keys(r.rec).length===0,r.tag);must(!r.note.includes('待查：'),r.note);await r.c.close();return r.note;
 });
 await check('2330 without scenario: card hidden, general margin intact',async()=>{
  const r=await page('2330');must(r.hidden,'card shown');must(/%/.test(r.val['安全邊際']),JSON.stringify(r.val));await r.c.close();
 });
 await check('4763 event without scenario: card hidden, event limits intact',async()=>{
  const r=await page('4763');must(r.hidden,'card shown');must(r.val['安全邊際']==='不提供',JSON.stringify(r.val));await r.c.close();
 });
 await check('all 429 reason codes translated (no 待查)',async()=>{
  const codes=new Set(Object.values(valuation.companies).flatMap(c=>c.recovery_scenario?.reasons||[]));
  const src=fs.readFileSync(path.join(pages,'public/legacy/app.js'),'utf8');const block=src.slice(src.indexOf('var REC_ZH={'),src.indexOf('var REC_BRANCH='));
  const missing=[...codes].filter(c=>!block.includes(c+':'));
  must(missing.length===0,missing.join(','));return [...codes].join(',');
 });
 await check('home: 47 ELIGIBLE never get a numeric margin; sort by margin unchanged',async()=>{
  const c=await context(),p=await c.newPage();p.on('pageerror',e=>errors.push('home: '+e.message));await p.goto(base+'#/home');
  await p.waitForFunction(()=>document.querySelectorAll('#h-body tr[id^="hr-"]').length>=1900,null,{timeout:60000});
  const el=Object.entries(valuation.companies).filter(([,c])=>c.recovery_scenario?.eligibility==='ELIGIBLE').map(([id])=>id);
  for(const id of el){const t=await p.$eval('#hr-'+id+' td[data-m]',x=>x.innerText).catch(()=>null);if(t!=null)must(!/%/.test(t),id+' margin '+t);}
  await c.close();return el.length+' checked';
 });
 await check('malicious / malformed scenario: escaped, ELIGIBLE non-PARTIAL shows no numbers',async()=>{
  const mutate=v=>{const s=v.companies['1219'].recovery_scenario;s.reasons=['<img src=x onerror=alert(1)>','ONE_LOSS_YEAR'];s.score_period='<b>x</b>';s.model_branch='<script>alert(2)</script>';
   v.companies['1220'].recovery_scenario={...v.companies['1220'].recovery_scenario,status:'OK',MOS:0.5};v.companies['1225'].recovery_scenario='bad';return v;};
  const r=await page('1219',{mutate});must(await r.p.$$eval('#s-reccard img,#s-reccard script,#s-reccard b',x=>x.length)===0,'injected element');
  must(r.note.includes('待查：<img'),r.note);await r.c.close();
  const r2=await page('1220',{mutate});must(Object.keys(r2.rec).length===0&&r2.tag==='不可得'&&!r2.note.includes('0.5'),r2.tag+JSON.stringify(r2.rec));await r2.c.close();
  const r3=await page('1225',{mutate});must(r3.hidden,'string scenario rendered');await r3.c.close();
 });
 /* Codex 2026-12-08 複查 FAIL 回歸：同分頁切到無情境公司、找不到的代號時，不得殘留上一家的情境 */
 await check('same-tab eligible to absent scenario and unknown company clears recovery',async()=>{
  const r=await page('1219');must(!r.hidden,'initial scenario hidden');
  await r.p.goto(base+'#/stock/2330/home');
  await r.p.waitForFunction(()=>document.getElementById('s-title')?.innerText.includes('2330'));
  must(await r.p.$eval('#s-reccard',e=>e.hidden),'previous scenario survived normal-company navigation');
  await r.p.goto(base+'#/stock/1219/home');
  await r.p.waitForFunction(()=>document.getElementById('s-title')?.innerText.includes('1219')&&!document.getElementById('s-reccard').hidden);
  await r.p.goto(base+'#/stock/0000/home');
  await r.p.waitForFunction(()=>document.getElementById('s-title')?.innerText.includes('找不到'));
  must(await r.p.$eval('#s-reccard',e=>e.hidden),'unknown company displays prior company recovery scenario');
  must(await r.p.$eval('#s-rec',e=>e.innerHTML==='')&&await r.p.$eval('#s-recnote',e=>e.innerHTML===''),'unknown company keeps prior scenario content');
  await r.p.goto(base+'#/stock/1213/home');
  await r.p.waitForFunction(()=>document.getElementById('s-title')?.innerText.includes('1213')&&!document.getElementById('s-reccard').hidden);
  must(await r.p.innerText('#s-rectag')==='不適用','card did not recover after unknown company');
  await r.c.close();
 });
 await check('390px: 1218 card no horizontal overflow',async()=>{
  const r=await page('1218',{viewport:{width:390,height:844}});must(!r.hidden,'hidden');
  must(await r.p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow');
  const order=await r.p.evaluate(()=>{const a=document.getElementById('s-valcard').getBoundingClientRect().top,b=document.getElementById('s-reccard').getBoundingClientRect().top,t=document.querySelector('#s-tree').getBoundingClientRect().top;return [a<b,b<t];});
  must(order[0]&&order[1],'mobile order '+order);
  if(process.env.SHOTS){await r.p.locator('#s-reccard').screenshot({path:path.join(process.env.SHOTS,'rec_1218_390.png')});}
  await r.c.close();
 });
 if(process.env.SHOTS)await check('desktop screenshot 1219',async()=>{const r=await page('1219');await r.p.locator('#pg-stock .split>.right').screenshot({path:path.join(process.env.SHOTS,'rec_1219_desktop.png')});await r.c.close();});
}finally{await browser.close()}
if(errors.length)results.push({name:'browser errors',status:'FAIL',errors});
const evidence={status:results.every(x=>x.status==='PASS')?'PASS':'FAIL',server_run:delivery.run,results};
fs.writeFileSync(out,JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence,null,1));if(evidence.status!=='PASS')process.exitCode=1;
