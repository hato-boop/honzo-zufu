"use strict";
/* 本草図譜 HONZO ZUFU — app.js */
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const store={
 get(k,d){try{const v=localStorage.getItem("honzo."+k);return v?JSON.parse(v):d;}catch(e){return d;}},
 set(k,v){try{localStorage.setItem("honzo."+k,JSON.stringify(v));}catch(e){}}
};
function validType(t){return Object.prototype.hasOwnProperty.call(HZ.TYPES,t);}
function cleanScores(s){const o={};HZ.TYPE_ORDER.forEach(t=>{const v=s&&Number(s[t]);o[t]=Number.isFinite(v)?Math.max(0,Math.min(99,v)):0;});return o;}
function cleanDiag(d){if(!d||!validType(d.main))return null;
 return {date:String(d.date||"").slice(0,10),main:d.main,sub:validType(d.sub)&&d.sub!==d.main?d.sub:null,scores:cleanScores(d.scores)};}
function cleanDiags(a){return Array.isArray(a)?a.map(cleanDiag).filter(Boolean):[];}
function cleanMemos(a){return Array.isArray(a)?a.filter(m=>m&&typeof m.text==="string"&&m.text.trim())
 .map(m=>({date:String(m.date||"").slice(0,10),text:m.text.slice(0,2000)})):[];}
let tab="zufu";
const tabScroll={};
let elSel="moku", simMode="normal";       // 図譜
let kksSel="ki", organSel="肝";
let quiz=null;                             // {i, answers[]}
let quizLock=false, resultSaved=false, taijiSel="yin";
let lastResult=cleanDiag(store.get("lastResult",null));
let yoseiType=validType(store.get("yoseiType",null))?store.get("yoseiType",null):((lastResult&&lastResult.main)||"平和");
(function restoreQuiz(){const q=store.get("quiz",null);
 if(q&&Array.isArray(q.answers)&&q.answers.length<=15&&q.answers.every(a=>Number.isInteger(a)&&a>=0&&a<=3)){
  quiz={i:Math.min(14,Math.max(0,Number(q.i)||0)),answers:q.answers.slice()};
  if(quiz.answers.length>=15){quiz.done=true;quiz.result=diagnose(quiz.answers);}}})();
let sekkiOffset=0;
const TABS=[["zufu","図","図譜"],["shindan","証","診断"],["yosei","養","養生"],["kiroku","録","記録"]];

function toast(msg){document.querySelectorAll(".toast").forEach(t=>t.remove());
 const t=document.createElement("div");t.className="toast";t.setAttribute("role","status");t.textContent=msg;
 document.body.appendChild(t);setTimeout(()=>t.remove(),2400);}
function preserveScroll(fn){const y=window.scrollY;fn();requestAnimationFrame(()=>window.scrollTo(0,y));}
function renderTabs(){
 $("#tabbar").innerHTML=TABS.map(([id,ic,label])=>
  `<button class="${tab===id?"on":""}" data-tab="${id}" aria-label="${label}" ${tab===id?'aria-current="page"':""}><span class="ic" aria-hidden="true">${ic}</span>${label}</button>`).join("");
 document.querySelectorAll("#tabbar button").forEach(b=>b.onclick=()=>{
  if(b.dataset.tab===tab){window.scrollTo({top:0,behavior:"smooth"});return;}
  tabScroll[tab]=window.scrollY;tab=b.dataset.tab;render();
  requestAnimationFrame(()=>window.scrollTo(0,tabScroll[tab]||0));});
}
function render(){renderTabs();({zufu:viewZufu,shindan:viewShindan,yosei:viewYosei,kiroku:viewKiroku})[tab]();}

/* ---------- SVG helpers ---------- */
function elById(id){return HZ.ELEMENTS.find(e=>e.id===id);}
function polar(cx,cy,r,deg){const a=(deg-90)*Math.PI/180;return [cx+r*Math.cos(a),cy+r*Math.sin(a)];}
function arrowLine(x1,y1,x2,y2,color,cls,width,marker){
 return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${width}" class="${cls}" marker-end="url(#${marker})" stroke-linecap="round"/>`;
}
function shorten(p,q,back){const dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy)||1;return [q[0]-dx/d*back,q[1]-dy/d*back];}

function gogyoSVG(){
 const cx=180,cy=172,R=118,nr=34;
 const pos={}; HZ.ELEMENTS.forEach((e,i)=>{pos[e.id]=polar(cx,cy,R,i*72);});
 let s=`<svg viewBox="0 0 360 358" width="360" role="img" aria-label="五行相生・相克図">
 <defs>
  <marker id="ahSei" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#3E7C6B"/></marker>
  <marker id="ahKoku" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#B83B2B"/></marker>
  <marker id="ahDim" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#C9BFA9"/></marker>
 </defs>`;
 /* 相克（星型） */
 HZ.ELEMENTS.forEach(e=>{
  const to=HZ.KOKU[e.id], p=pos[e.id], q=shorten(p,pos[to],nr+6);
  const active=(simMode==="normal"&&elSel===e.id)||(simMode==="stress"&&e.id==="moku")||(simMode==="cold"&&e.id==="sui");
  s+=arrowLine(p[0],p[1],q[0],q[1],active?"#B83B2B":"#D8CFC0",active?"arrow-koku blink":"",active?3:1.6,active?"ahKoku":"ahDim");
 });
 /* 相生（外周） */
 HZ.ELEMENTS.forEach(e=>{
  const to=HZ.SEI[e.id], p=pos[e.id], q=shorten(p,pos[to],nr+6);
  const active=simMode==="normal"&&elSel===e.id;
  const mid=polar(cx,cy,R+26,(HZ.ELEMENTS.indexOf(e)*72+36));
  s+=`<path d="M${p[0].toFixed(1)},${p[1].toFixed(1)} Q${mid[0].toFixed(1)},${mid[1].toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}" fill="none" stroke="${active?"#3E7C6B":"#C9BFA9"}" stroke-width="${active?3.4:1.8}" class="${active?"arrow-sei":""}" marker-end="url(#${active?"ahSei":"ahDim"})" stroke-linecap="round"/>`;
 });
 /* ノード */
 HZ.ELEMENTS.forEach(e=>{
  const [x,y]=pos[e.id];
  let cls="el-node", fill=e.color;
  if(simMode==="stress"&&e.id==="do"){cls+=" shake";fill="#B83B2B";}
  if(simMode==="cold"&&e.id==="ka"){cls+=" burn";fill="#D63A22";}
  if(simMode==="cold"&&e.id==="sui"){fill="#B9C4CC";}
  const sel=simMode==="normal"&&elSel===e.id;
  s+=`<g class="${cls}" data-el="${e.id}" role="button" tabindex="0" aria-label="${e.kanji}（${e.organ}）" aria-pressed="${sel}">
   <circle cx="${x}" cy="${y}" r="${nr}" fill="${fill}" stroke="${sel?"#2C2A29":"#FAF7F0"}" stroke-width="${sel?3.5:2.5}"/>
   <circle cx="${x}" cy="${y}" r="${nr-5}" fill="none" stroke="rgba(250,247,240,.65)" stroke-width="1.2" stroke-dasharray="3 4"/>
   <text x="${x}" y="${y+2}" text-anchor="middle" dominant-baseline="middle" font-size="27" fill="#FFF9EE" font-family="var(--serif)" font-weight="700">${e.kanji}</text>
   <text x="${x}" y="${y+nr+16}" text-anchor="middle" font-size="12.5" fill="#6B655E">${e.organ}・${e.season}</text></g>`;
 });
 s+=`<text x="${cx}" y="${cy-6}" text-anchor="middle" font-size="15" fill="#2C2A29" font-family="var(--serif)" letter-spacing="3">五行</text>
     <text x="${cx}" y="${cy+16}" text-anchor="middle" font-size="10.5" fill="#6B655E">相生・相克</text></svg>`;
 return s;
}
function kksSVG(){
 const items=HZ.KIKETSUISUI, cx=150,cy=104,R=66;
 let s=`<svg viewBox="0 0 300 208" width="300" role="img" aria-label="気・血・水の循環図">
 <defs><marker id="ahK" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8A7F68"/></marker></defs>`;
 const pos=items.map((_,i)=>polar(cx,cy,R,i*120));
 items.forEach((it,i)=>{const p=pos[i],q=shorten(p,pos[(i+1)%3],40);
  const mid=polar(cx,cy,R+24,i*120+60);
  s+=`<path d="M${p[0].toFixed(1)},${p[1].toFixed(1)} Q${mid[0].toFixed(1)},${mid[1].toFixed(1)} ${q[0].toFixed(1)},${q[1].toFixed(1)}" fill="none" stroke="#B9AC97" stroke-width="2.4" class="arrow-sei" marker-end="url(#ahK)"/>`;});
 items.forEach((it,i)=>{const [x,y]=pos[i];const sel=kksSel===it.id;
  s+=`<g class="el-node" data-kks="${it.id}" role="button" tabindex="0" aria-label="${it.kanji}" aria-pressed="${sel}">
   <circle cx="${x}" cy="${y}" r="33" fill="${it.color}" stroke="${sel?"#2C2A29":"#FAF7F0"}" stroke-width="${sel?3.5:2.5}"/>
   <text x="${x}" y="${y+2}" text-anchor="middle" dominant-baseline="middle" font-size="26" fill="#FFF9EE" font-family="var(--serif)" font-weight="700">${it.kanji}</text></g>`;});
 return s+"</svg>";
}
function bodySVG(){
 const spots={肝:[196,118],心:[168,96],脾:[150,140],肺:[128,92],腎:[150,168]};
 let s=`<svg viewBox="0 0 300 300" width="280" role="img" aria-label="五臓マッピング">
  <path d="M150 26 a20 20 0 1 1 -.01 0 M118 62 Q150 48 182 62 L196 150 Q198 196 186 262 L164 262 L156 176 L144 176 L136 262 L114 262 Q102 196 104 150 Z"
   fill="#EFE6D4" stroke="#8A7F68" stroke-width="2.2" stroke-linejoin="round"/>`;
 HZ.ORGANS.forEach(o=>{const e=elById(o.el),[x,y]=spots[o.kanji];const sel=organSel===o.kanji;
  s+=`<g class="el-node" data-organ="${o.kanji}" role="button" tabindex="0" aria-label="${o.kanji}" aria-pressed="${sel}">
   <circle cx="${x}" cy="${y}" r="25" fill="transparent"/>
   <circle cx="${x}" cy="${y}" r="${sel?17:14}" fill="${e.color}" stroke="${sel?"#2C2A29":"#FAF7F0"}" stroke-width="${sel?3:2}"/>
   <text x="${x}" y="${y+1}" text-anchor="middle" dominant-baseline="middle" font-size="14" fill="#FFF9EE" font-family="var(--serif)" font-weight="700">${o.kanji}</text></g>`;});
 return s+"</svg>";
}
function taijiSVG(){
 return `<svg viewBox="0 0 200 200" width="170" role="img" aria-label="陰陽太極図">
  <g class="el-node" data-taiji="yang" role="button" tabindex="0" aria-label="陽" aria-pressed="${taijiSel==="yang"}"><circle cx="58" cy="100" r="42" fill="transparent"/></g>
  <g class="el-node" data-taiji="yin" role="button" tabindex="0" aria-label="陰" aria-pressed="${taijiSel==="yin"}"><circle cx="142" cy="100" r="42" fill="transparent"/></g>
  <circle cx="100" cy="100" r="86" fill="#FAF7F0" stroke="#2C2A29" stroke-width="2.5"/>
  <path d="M100 14 a86 86 0 0 1 0 172 a43 43 0 0 1 0-86 a43 43 0 0 0 0-86z" fill="#2C2A29"/>
  <circle cx="100" cy="57" r="11" fill="#FAF7F0"/><circle cx="100" cy="143" r="11" fill="#2C2A29"/>
  <text x="52" y="106" font-size="17" fill="#2C2A29" font-family="var(--serif)" font-weight="700">陽</text>
  <text x="132" y="106" font-size="17" fill="#FAF7F0" font-family="var(--serif)" font-weight="700">陰</text></svg>`;
}
function tongueSVG(o){
 const shape=o.shape||"normal";
 let path;
 if(shape==="teeth") path="M14 18 Q14 6 34 4 L86 4 Q106 6 106 18 Q112 30 104 40 Q112 52 102 62 Q108 76 94 84 Q78 96 60 96 Q42 96 26 84 Q12 76 18 62 Q8 52 16 40 Q8 30 14 18 Z";
 else if(shape==="crack") path="M38 6 Q60 2 82 6 Q90 40 84 72 Q76 94 60 96 Q44 94 36 72 Q30 40 38 6 Z";
 else if(shape==="tip") path="M30 8 Q60 2 90 8 Q98 44 86 74 Q74 94 60 104 Q46 94 34 74 Q22 44 30 8 Z";
 else path="M28 8 Q60 2 92 8 Q100 44 88 74 Q76 94 60 96 Q44 94 32 74 Q20 44 28 8 Z";
 let inner="";
 if(o.spots) inner=[[42,34],[66,26],[78,52],[50,64],[62,80]].map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="#6E3A47" opacity=".8"/>`).join("");
 if(shape==="crack") inner=`<path d="M60 18 L56 40 L64 58 L58 82 M44 34 L56 44 M76 34 L64 46" stroke="#B96A6A" stroke-width="2" fill="none" stroke-linecap="round"/>`;
 if(shape==="tip") inner=`<ellipse cx="60" cy="88" rx="17" ry="15" fill="#C93B3B" opacity=".85"/>`;
 if(o.coat) inner+=`<ellipse cx="60" cy="44" rx="27" ry="34" fill="${o.coat}" opacity="${o.coatOp}"/>`;
 if(o.gloss) inner+=`<path d="M42 24 Q50 52 46 78" stroke="#FFFFFF" stroke-width="5" fill="none" opacity=".55" stroke-linecap="round"/>`;
 return `<svg viewBox="0 0 120 110" width="72" height="66" aria-hidden="true">
  <path d="${path}" fill="${o.fill}" stroke="#A96A6A" stroke-width="2"/>${inner}
  <path d="M60 14 Q58 44 60 78" stroke="rgba(150,80,80,.35)" stroke-width="2" fill="none"/></svg>`;
}
function radarSVG(axes){
 const cx=140,cy=132,R=86,n=axes.length;
 const pt=(i,v)=>polar(cx,cy,R*Math.max(15,Math.min(100,v))/100,i*360/n);
 let s=`<svg viewBox="0 0 280 270" width="280" role="img" aria-label="気血水陰陽レーダーチャート">`;
 [25,50,75,100].forEach(g=>{s+=`<polygon points="${axes.map((_,i)=>polar(cx,cy,R*g/100,i*360/n).map(v=>v.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="#D8CFC0" stroke-width="1"/>`;});
 axes.forEach((a,i)=>{const [x,y]=polar(cx,cy,R,i*360/n);s+=`<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#D8CFC0"/>`;
  const [lx,ly]=polar(cx,cy,R+22,i*360/n);
  s+=`<text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" font-size="16" font-family="var(--serif)" font-weight="700" fill="#2C2A29">${a[0]}</text>
      <text x="${lx}" y="${ly+17}" text-anchor="middle" font-size="11" fill="#6B655E">${Math.round(Math.max(15,Math.min(100,a[1])))}</text>`;});
 s+=`<polygon points="${axes.map((a,i)=>pt(i,a[1]).map(v=>v.toFixed(1)).join(",")).join(" ")}" fill="rgba(92,122,82,.28)" stroke="#5C7A52" stroke-width="2.5" stroke-linejoin="round"/>`;
 axes.forEach((a,i)=>{const [x,y]=pt(i,a[1]);s+=`<circle cx="${x}" cy="${y}" r="4" fill="#B83B2B"/>`;});
 return s+"</svg>";
}
function foodIcon(name){
 const c=name.includes("生姜")||name.includes("にら")||name.includes("ねぎ")?"#C49A45":
  name.includes("魚")||name.includes("牡蠣")||name.includes("あさり")?"#4A6B82":
  name.includes("柑橘")||name.includes("梨")?"#C49A45":"#5C7A52";
 return `<svg viewBox="0 0 44 44" width="38" height="38" aria-hidden="true">
  <circle cx="22" cy="25" r="14" fill="${c}" opacity=".85"/>
  <path d="M22 12 Q24 5 31 4 Q30 11 23 12" fill="#5C7A52"/>
  <path d="M22 12 Q21 8 19 6" stroke="#6B655E" stroke-width="2" fill="none"/></svg>`;
}
function tsuboSVG(name){
 const leg=/足三里|三陰交|太衝|豊隆|太渓|照海|血海/.test(name);
 const hand=/合谷/.test(name);
 let base,dot;
 if(hand){base=`<path d="M30 96 L34 52 Q30 30 40 18 L46 44 L52 14 Q58 12 59 40 L66 16 Q72 16 71 44 L78 24 Q84 26 80 52 Q88 70 78 96 Z" fill="#EFE6D4" stroke="#8A7F68" stroke-width="2.2" stroke-linejoin="round"/>`;dot=[58,58];}
 else if(leg){base=`<path d="M42 6 L50 52 Q52 74 46 96 L78 96 Q70 84 66 70 L62 6 Z" fill="#EFE6D4" stroke="#8A7F68" stroke-width="2.2" stroke-linejoin="round"/>`;dot=name==="太衝"?[58,84]:[56,44];}
 else{base=`<path d="M28 100 Q26 40 60 22 Q94 40 92 100 Z" fill="#EFE6D4" stroke="#8A7F68" stroke-width="2.2"/>`;dot=[60,66];}
 return `<svg viewBox="0 0 120 108" width="76" height="68" aria-hidden="true">${base}
  <circle cx="${dot[0]}" cy="${dot[1]}" r="9" fill="none" stroke="#B83B2B" stroke-width="2" class="blink"/>
  <circle cx="${dot[0]}" cy="${dot[1]}" r="3.6" fill="#B83B2B"/></svg>`;
}

/* ---------- タブ1 図譜 ---------- */
function viewZufu(){
 const e=elById(elSel);
 let simCard="";
 if(simMode==="stress") simCard=`<div class="card"><h3>不調シミュレート：ストレス過多（木が暴走）</h3>
  <p>ストレスで<b>木（肝）</b>の気が張りすぎると、相克の相手である<b>土（脾・胃）</b>を強く抑えつけます（<b>木克土</b>）。</p>
  <p class="small">イライラすると胃が痛くなる・食欲が落ちるのは、この関係で説明されます。香りの食材、軽い運動、深呼吸で木の気を巡らせるのが養生の入口です。</p></div>`;
 if(simMode==="cold") simCard=`<div class="card"><h3>不調シミュレート：冷え・過労（水が不足）</h3>
  <p><b>水（腎）</b>の潤い・冷却が不足すると、相克で抑えられていた<b>火（心）</b>が燃え上がります（水克火の弱まり）。</p>
  <p class="small">疲れすぎると逆に眠れなくなる・のぼせるのは、この関係で説明されます。早寝と温め、潤いを補うことが養生の入口です。</p></div>`;
 const kks=HZ.KIKETSUISUI.find(k=>k.id===kksSel);
 const organ=HZ.ORGANS.find(o=>o.kanji===organSel);
 $("#main").innerHTML=`
 <h2>図譜 — 東洋医学の全体像</h2>
 <p class="lead">五行の要素をタップすると、相生（育てる）と相克（抑える）の流れが光り、下の解説が切り替わります。</p>
 <div class="seg" role="tablist" aria-label="モード切替">
  <button data-sim="normal" class="${simMode==="normal"?"on":""}" aria-pressed="${simMode==="normal"}">通常モード</button>
  <button data-sim="stress" class="${simMode==="stress"?"on":""}" aria-pressed="${simMode==="stress"}">ストレス過多</button>
  <button data-sim="cold" class="${simMode==="cold"?"on":""}" aria-pressed="${simMode==="cold"}">冷え・過労</button>
 </div>
 <div class="card">
  <h3>五行相生・相克図</h3>
  <div class="svg-wrap">${gogyoSVG()}</div>
  <div class="legend"><span><span class="sw" style="border-color:#3E7C6B"></span>相生（育てる・助ける）</span>
  <span><span class="sw" style="border-color:#B83B2B"></span>相克（抑える）</span></div>
 </div>
 ${simCard}
 <div class="card" id="elCard">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
   <h3 style="color:${e.color}">${e.kanji} — ${e.organ}（${e.season}）</h3>
   <span class="stamp stamp-lg pon" aria-hidden="true">${e.kanji}</span>
  </div>
  <p>${esc(e.role)}</p>
  <table class="kv">
   <tr><th>対応する五臓</th><td>${e.organ}（腑：${e.pair}）</td></tr>
   <tr><th>季節・気候</th><td>${e.season}・${e.climate}</td></tr>
   <tr><th>五味</th><td>${e.taste}</td></tr>
   <tr><th>感情</th><td>${e.emotion}</td></tr>
   <tr><th>関わる部位</th><td>${e.body}</td></tr>
   <tr><th>相生・相克</th><td>${e.kanji}は${elById(HZ.SEI[e.id]).kanji}を育て、${elById(HZ.KOKU[e.id]).kanji}を抑える</td></tr>
   <tr><th>不調のサイン</th><td>${esc(e.sign)}</td></tr>
  </table>
 </div>
 <div class="card">
  <h3>気・血・水</h3>
  <div class="svg-wrap">${kksSVG()}</div>
  <p><b style="color:${kks.color}">${kks.kanji}</b>：${esc(kks.role)}</p>
  <p class="small">${esc(kks.lack)}<br>${esc(kks.stuck)}</p>
 </div>
 <div class="card">
  <h3>五臓六腑・陰陽バランス</h3>
  <div class="svg-wrap">${bodySVG()}</div>
  <p><b>${organ.kanji}</b>：${esc(organ.text)}</p>
  <div class="svg-wrap" style="margin-top:10px">${taijiSVG()}</div>
  <p class="small">陰陽は対立しながら互いを生み出す関係。図の左右をタップすると説明が切り替わります。</p>
  <p><b>${taijiSel==="yang"?"陽":"陰"}</b>：${taijiSel==="yang"
    ?"温め・活動・発散の働き。強すぎるとほてり・のぼせ・眠りにくさとして現れやすくなります。"
    :"潤い・休息・収める働き。強すぎると冷え・重だるさ・むくみとして現れやすくなります。"}</p>
 </div>
 <p class="note">本アプリは東洋医学の考え方を学ぶための学習・自己観察用です。医療診断ではありません。症状が気になる場合は医療機関へご相談ください。</p>`;
 document.querySelectorAll("[data-sim]").forEach(b=>b.onclick=()=>preserveScroll(()=>{
  simMode=b.dataset.sim;if(simMode==="stress")elSel="do";if(simMode==="cold")elSel="ka";viewZufu();}));
 const bindNode=(sel,fn)=>document.querySelectorAll(sel).forEach(g=>{
  g.onclick=()=>preserveScroll(()=>fn(g));
  g.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();preserveScroll(()=>fn(g));}};});
 document.querySelectorAll("[data-el]").forEach(g=>{
  const go=()=>{elSel=g.dataset.el;simMode="normal";viewZufu();
   const c=$("#elCard");if(c)c.scrollIntoView({behavior:"smooth",block:"nearest"});};
  g.onclick=go;g.onkeydown=ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();go();}};});
 bindNode("[data-kks]",g=>{kksSel=g.dataset.kks;viewZufu();});
 bindNode("[data-organ]",g=>{organSel=g.dataset.organ;viewZufu();});
 bindNode("[data-taiji]",g=>{taijiSel=g.dataset.taiji;viewZufu();});
}

/* ---------- タブ2 診断 ---------- */
function diagnose(answers){
 const scores={}; HZ.TYPE_ORDER.forEach(t=>scores[t]=0);
 answers.forEach((ai,qi)=>{const s=HZ.QUESTIONS[qi].opts[ai].s;
  Object.keys(s).forEach(k=>{scores[k]=(scores[k]||0)+s[k];});});
 const sorted=HZ.TYPE_ORDER.map(t=>[t,scores[t]]).sort((a,b)=>b[1]-a[1]);
 let main,sub=null;
 if(sorted.every(([,v])=>v<=3)){main="平和";}
 else{main=sorted[0][0];
  if(sorted[1][1]>=4 && sorted[0][1]-sorted[1][1]<=2) sub=sorted[1][0];}
 const pct=t=>Math.min(100,Math.round((scores[t]/12)*100));
 const axes=[["気",100-(scores["気虚"]*8+scores["気滞"]*5)],
             ["血",100-(scores["血虚"]*8+scores["瘀血"]*6)],
             ["水",100-(scores["痰湿"]*9)],
             ["陰",100-(scores["陰虚"]*9)],
             ["陽",100-(scores["陽虚"]*9)]]
   .map(([k,v])=>[k,Math.max(15,Math.min(100,v))]);
 return {scores,sorted,main,sub,pct,axes};
}
function viewShindan(){
 if(quiz&&quiz.done){viewResult();return;}
 if(!quiz){
  $("#main").innerHTML=`
  <h2>診断 — 体質（証）を知る</h2>
  <p class="lead">日常感覚の問診12問＋簡易舌診3問、全15問。直感で近いものを選んでください。</p>
  <div class="card" style="text-align:center">
   <div class="stamp stamp-lg" aria-hidden="true">証</div>
   <p>気虚・気滞・血虚・瘀血・陰虚・痰湿・陽虚・平和の8タイプから、あなたの傾向を判定します。</p>
   <button class="btn shu block" id="startQuiz">診断をはじめる</button>
   ${lastResult?`<p class="small" style="margin-top:12px">前回の結果：${esc(lastResult.main)}${lastResult.sub?" × "+esc(lastResult.sub):""}（${esc(lastResult.date)}）</p>`:""}
  </div>
  <p class="note">この診断は学習・自己観察用であり、医療診断ではありません。体調不良が続く場合は医療機関へご相談ください。</p>`;
  $("#startQuiz").onclick=()=>{quiz={i:0,answers:[]};resultSaved=false;store.set("quiz",quiz);viewShindan();};
  return;
 }
 const i=quiz.i,q=HZ.QUESTIONS[i];
 const isTongue=!!q.tongue;
 $("#main").innerHTML=`
 <div class="qhead"><span>${isTongue?"舌診パート（鏡で舌を確認）":"問診パート"}</span><span>${i+1} / 15問</span></div>
 <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="15" aria-valuenow="${i+1}" aria-label="診断の進み具合"><i style="width:${(i+1)/15*100}%"></i></div>
 <div class="card">
  <h3>${esc(q.q)}</h3>
  ${isTongue?'<p class="small">鏡で自分の舌を見て、一番近いイラストをタップしてください。</p>':""}
  <div id="opts">${q.opts.map((o,oi)=>
   `<button class="opt ${quiz.answers[i]===oi?"sel":""}" data-oi="${oi}">${isTongue?tongueSVG(o):""}<span>${esc(o.t)}</span></button>`).join("")}
  </div>
  <div class="navrow">
   <button class="btn sub" id="qBack" ${i===0?"disabled":""}>← 戻る</button>
   <button class="btn sub" id="qQuit">中断して最初へ</button>
   <span class="small">${i===14?"最後の質問です":"選ぶと次へ進みます"}</span>
  </div>
 </div>`;
 document.querySelectorAll("#opts .opt").forEach(b=>b.onclick=()=>{
  if(quizLock)return; quizLock=true;
  quiz.answers[i]=Number(b.dataset.oi);
  document.querySelectorAll("#opts .opt").forEach(x=>{x.disabled=true;x.classList.toggle("sel",x===b);});
  store.set("quiz",{i:quiz.i,answers:quiz.answers});
  setTimeout(()=>{quizLock=false;
   if(i<14){quiz.i=i+1;store.set("quiz",{i:quiz.i,answers:quiz.answers});viewShindan();}
   else{quiz.done=true;quiz.result=diagnose(quiz.answers);resultSaved=false;
    store.set("quiz",{i:14,answers:quiz.answers});viewShindan();}
   window.scrollTo(0,0);
  },220);
 });
 const back=$("#qBack"); if(back&&i>0) back.onclick=()=>{if(quizLock)return;quiz.i=i-1;
  store.set("quiz",{i:quiz.i,answers:quiz.answers});viewShindan();};
 const quit=$("#qQuit"); if(quit) quit.onclick=()=>{if(quizLock)return;
  if(confirm("診断を中断して最初に戻りますか？（回答は消えます）")){quiz=null;store.set("quiz",null);viewShindan();}};
}
function viewResult(){
 const r=quiz.result, t=HZ.TYPES[r.main];
 const top3=r.sorted.slice(0,3);
 $("#main").innerHTML=`
 <h2>診断結果</h2>
 <div class="card">
  <div class="result-head">
   <span class="stamp stamp-lg pon" aria-hidden="true">${r.main}</span>
   <div><h3 style="margin:0">${r.main}${r.sub?" × "+r.sub:""}タイプ</h3>
   <p class="small" style="margin:2px 0 0">${esc(t.title)}${r.sub?" ＋ "+esc(HZ.TYPES[r.sub].title):""}</p></div>
  </div>
  <p>${esc(t.desc)}</p>
  ${r.sub?`<p class="small">${esc(HZ.COMBO_NOTE(r.main,r.sub))}</p>`:""}
  <p><b>優先ケア：</b>${esc(t.care)}</p>
  <div>${top3.map(([name,v])=>`<span class="badge">${name} <b>${r.pct(name)}%</b><span class="small">(${v}点)</span></span>`).join("")}</div>
  <div class="svg-wrap">${radarSVG(r.axes)}</div>
  <p class="small" style="text-align:center">気・血・水・陰・陽の充実度（目安）</p>
  <button class="btn shu block" id="goYosei">養生指南を見る</button>
  <div class="navrow">
   <button class="btn sub" id="saveRec" ${resultSaved?"disabled":""}>${resultSaved?"保存済み":"記録に保存"}</button>
   <button class="btn sub" id="retry">もう一度診断</button>
  </div>
 </div>
 <p class="note">学習・自己観察用の目安です。医療診断ではありません。症状が気になる場合は医療機関へご相談ください。</p>`;
 $("#goYosei").onclick=()=>{yoseiType=r.main;store.set("yoseiType",yoseiType);
  tabScroll[tab]=window.scrollY;tab="yosei";render();window.scrollTo(0,0);};
 $("#retry").onclick=()=>{quiz=null;resultSaved=false;store.set("quiz",null);viewShindan();window.scrollTo(0,0);};
 $("#saveRec").onclick=()=>{
  if(resultSaved)return; resultSaved=true;
  const rec={date:new Date().toISOString().slice(0,10),main:r.main,sub:r.sub,scores:r.scores};
  const list=cleanDiags(store.get("diagnoses",[]));list.unshift(rec);store.set("diagnoses",list);
  lastResult=rec;store.set("lastResult",rec);toast("記録に保存しました");viewResult();
 };
}

/* ---------- タブ3 養生 ---------- */
function currentSekkiIndex(date){
 const d=date||new Date();let idx=HZ.SEKKI.length-1;
 for(let i=0;i<HZ.SEKKI.length;i++){const [,m,day]=HZ.SEKKI[i];
  if(d.getMonth()+1>m||(d.getMonth()+1===m&&d.getDate()>=day)) idx=i;}
 /* 年始（小寒前）は前年の冬至 */
 if(d.getMonth()===0&&d.getDate()<HZ.SEKKI[0][2]) idx=HZ.SEKKI.length-1;
 return idx;
}
function viewYosei(){
 const base=currentSekkiIndex();
 const idx=((base+sekkiOffset)%24+24)%24;
 const [name,m,day,organ,climate,advice]=HZ.SEKKI[idx];
 const y=HZ.YOSEI[yoseiType];
 $("#main").innerHTML=`
 <h2>養生 — 二十四節気と体質</h2>
 <div class="card sekki-card">
  <p class="sekki-sub">${sekkiOffset===0?"今期の養生暦":(sekkiOffset>0?sekkiOffset+"つ先の節気":(-sekkiOffset)+"つ前の節気")} ・ ${m}月${day}日頃〜</p>
  <p class="sekki-name">${name}</p>
  <p class="sekki-sub">対応する五臓：${organ} ／ ${esc(climate)}</p>
  <p>${esc(advice)}</p>
  ${lastResult?`<p class="note" style="text-align:left"><b>今の季節 × あなたの体質（${esc(lastResult.main)}）</b><br>${esc(HZ.SEASON_TYPE_ADVICE(organ,lastResult.main))}</p>`
             :`<p class="small">診断タブで体質を判定すると、季節×体質のアドバイスが表示されます。</p>`}
  <div class="navrow">
   <button class="btn sub" id="sekPrev">← 前の節気</button>
   ${sekkiOffset!==0?'<button class="btn sub" id="sekNow">今期に戻る</button>':"<span></span>"}
   <button class="btn sub" id="sekNext">次の節気 →</button>
  </div>
 </div>
 <h3 style="margin:18px 0 10px">体質別・養生指南</h3>
 <div class="chips">${Object.keys(HZ.TYPES).map(t=>
  `<button class="chip ${yoseiType===t?"on":""}" data-type="${t}" aria-pressed="${yoseiType===t}">${t}</button>`).join("")}</div>
 <div class="card">
  <div style="display:flex;justify-content:space-between;align-items:flex-start">
   <h3>${yoseiType}タイプの養生</h3><span class="stamp stamp-sm pon" aria-hidden="true">${yoseiType}</span>
  </div>
  <p class="small">${esc(HZ.TYPES[yoseiType].desc)}</p>
  <h3>おすすめの食材</h3>
  <div class="foods">${y.foods.map(([n,d])=>
   `<div class="food">${foodIcon(n)}<div><b>${esc(n)}</b><span>${esc(d)}</span></div></div>`).join("")}</div>
  <h3 style="margin-top:16px">おすすめのツボ</h3>
  <div class="tsubo-list">${y.tsubo.map(([n,d])=>`<div class="tsubo">${tsuboSVG(n)}<div><b>${esc(n)}</b><br><span class="small">${esc(d)}。痛気持ちいい程度に、息を吐きながら5秒×3回ほど優しく押します。</span></div></div>`).join("")}</div>
  <table class="kv">
   <tr><th>避けること</th><td>${esc(y.avoid)}</td></tr>
   <tr><th>おすすめのお茶</th><td>${esc(y.tea)}</td></tr>
   <tr><th>過ごし方</th><td>${esc(y.life)}</td></tr>
  </table>
 </div>
 <p class="note">養生法は一般的な生活の知恵として紹介しています。薬・サプリの開始や中止の判断は行いません。体調不良が続く場合は医療機関へご相談ください。</p>`;
 $("#sekPrev").onclick=()=>preserveScroll(()=>{sekkiOffset=Math.max(-12,sekkiOffset-1);viewYosei();});
 $("#sekNext").onclick=()=>preserveScroll(()=>{sekkiOffset=Math.min(12,sekkiOffset+1);viewYosei();});
 const now=$("#sekNow"); if(now) now.onclick=()=>preserveScroll(()=>{sekkiOffset=0;viewYosei();});
 document.querySelectorAll("[data-type]").forEach(b=>b.onclick=()=>preserveScroll(()=>{
  yoseiType=b.dataset.type;store.set("yoseiType",yoseiType);viewYosei();}));
}

/* ---------- タブ4 記録 ---------- */
function viewKiroku(){
 const diags=cleanDiags(store.get("diagnoses",[]));
 const memos=cleanMemos(store.get("memos",[]));
 $("#main").innerHTML=`
 <h2>記録 — 養生記録</h2>
 <p class="lead">診断結果と日々のメモは、この端末の中（localStorage）に保存されます。</p>
 <div class="card">
  <h3>体質診断の履歴</h3>
  ${diags.length?'<div class="rec-list">'+diags.map((d,i)=>`
   <div class="rec"><div class="rec-head">
    <span><b>${esc(d.main)}${d.sub?" × "+esc(d.sub):""}</b> <span class="small">${esc(d.date)}</span></span>
    <button class="del" data-del-diag="${i}">削除</button></div>
    <span class="small">${HZ.TYPE_ORDER.map(t=>`${t} ${d.scores&&d.scores[t]!=null?d.scores[t]:0}`).join(" ／ ")}</span>
   </div>`).join("")+'</div>':'<p class="small">まだ記録がありません。診断タブから判定して「記録に保存」を押してください。</p>'}
 </div>
 <div class="card">
  <h3>体調・舌のメモ</h3>
  <textarea id="memoText" placeholder="例：舌苔が白く厚い。夕方だるい。生姜湯を飲んだ。" aria-label="メモ"></textarea>
  <div style="height:10px"></div>
  <button class="btn block" id="addMemo">メモを追加</button>
  <div style="height:14px"></div>
  ${memos.length?'<div class="rec-list">'+memos.map((mm,i)=>`
   <div class="rec"><div class="rec-head"><span class="small">${esc(mm.date)}</span>
   <button class="del" data-del-memo="${i}">削除</button></div>
   <p style="margin:6px 0 0">${esc(mm.text)}</p></div>`).join("")+'</div>':'<p class="small">メモはまだありません。</p>'}
 </div>
 <div class="card">
  <h3>バックアップ</h3>
  <p class="small">診断履歴とメモをJSONファイルで書き出し・読み込みできます。</p>
  <div class="navrow">
   <button class="btn sub" id="exportBtn">JSONエクスポート</button>
   <label class="btn sub" for="importFile" style="cursor:pointer">JSONインポート</label>
   <input type="file" id="importFile" accept="application/json,.json" hidden>
  </div>
 </div>`;
 document.querySelectorAll("[data-del-diag]").forEach(b=>b.onclick=()=>{
  if(!confirm("この診断記録を削除しますか？"))return;
  const list=cleanDiags(store.get("diagnoses",[]));list.splice(Number(b.dataset.delDiag),1);
  store.set("diagnoses",list);preserveScroll(viewKiroku);toast("削除しました");});
 document.querySelectorAll("[data-del-memo]").forEach(b=>b.onclick=()=>{
  if(!confirm("このメモを削除しますか？"))return;
  const list=cleanMemos(store.get("memos",[]));list.splice(Number(b.dataset.delMemo),1);
  store.set("memos",list);preserveScroll(viewKiroku);toast("削除しました");});
 $("#addMemo").onclick=()=>{
  const text=$("#memoText").value.trim();if(!text){toast("メモを入力してください");return;}
  const list=cleanMemos(store.get("memos",[]));
  list.unshift({date:new Date().toISOString().slice(0,10),text:text.slice(0,2000)});store.set("memos",list);
  preserveScroll(viewKiroku);toast("メモを追加しました");};
 $("#exportBtn").onclick=()=>{
  const data={app:"honzo-zufu",version:1,exportedAt:new Date().toISOString(),
   diagnoses:cleanDiags(store.get("diagnoses",[])),memos:cleanMemos(store.get("memos",[])),lastResult:lastResult};
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  a.download="honzo-zufu-data.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);};
 $("#importFile").onchange=ev=>{
  const f=ev.target.files[0];if(!f)return;
  f.text().then(txt=>{try{const d=JSON.parse(txt);
    if(!d||typeof d!=="object"||(!Array.isArray(d.diagnoses)&&!Array.isArray(d.memos)))throw new Error("bad");
    if(!confirm("現在の記録を、読み込むデータで置き換えますか？"))return;
    if(Array.isArray(d.diagnoses))store.set("diagnoses",cleanDiags(d.diagnoses));
    if(Array.isArray(d.memos))store.set("memos",cleanMemos(d.memos));
    const lr=cleanDiag(d.lastResult);
    if(lr){store.set("lastResult",lr);lastResult=lr;yoseiType=lr.main;store.set("yoseiType",yoseiType);}
    toast("インポートしました");preserveScroll(viewKiroku);
   }catch(e){toast("JSONを読み込めませんでした");}
   finally{ev.target.value="";}});};
}

render();
if("serviceWorker" in navigator){navigator.serviceWorker.register("./sw.js").catch(()=>{});}
