// ==UserScript==
// @name         mortal设置
// @namespace    https://github.com/Chtholly-NS/userscripts
// @version      1.0.0
// @description  mjai.ekyu.moe 自动套用偏好：模型 4.1b、classic 界面、显示 rating 并按分数上色、展开元数据
// @author       Chtholly-NS
// @match        https://mjai.ekyu.moe/*
// @run-at       document-end
// @updateURL    https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/mortal-settings.user.js
// @downloadURL  https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/mortal-settings.user.js
// @grant        none
// ==/UserScript==

(()=>{
const W=new WeakMap(),
F=[["#mortal-model-tag","4.1b"],['select[name="ui"]',"classic"],['input[name="show-rating"]',1]],
K=e=>e?.tagName==="DT"&&e.textContent.trim().toLowerCase()==="rating",
B=d=>{
if(d?.tagName!=="DD")return;
let b=d.querySelector(":scope>.mortal-rating");
if(!b){b=document.createElement("span");b.className="mortal-rating";b.append(...d.childNodes);d.append(b)}
else if(d.childNodes.length>1||d.firstChild!==b)for(const n of[...d.childNodes])n!==b&&b.append(n);
const v=parseFloat(b.textContent),
c=isFinite(v)?v>=87?"green;color:white":v>=83?"yellow;color:black":v>=0?"red;color:white":"":"";
if(b._c!==c){b._c=c;b.style.cssText=c?"font-weight:bold;padding:0 5px;border-radius:5px;background:"+c:""}
};
let E=1;
const G=r=>{
for(const[q,v]of F){
const e=r===document?r.querySelector(q):r.matches(q)?r:r.querySelector(q);
if(e&&W.get(e)!==E){
if(v===1)e.checked||e.click();
else if(e.value!==v){
const s=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value")?.set;
s?s.call(e,v):e.value=v;
e.dispatchEvent(new Event("input",{bubbles:1}));
e.dispatchEvent(new Event("change",{bubbles:1}));
}
W.set(e,E);
}
}
for(const s of r.tagName==="SUMMARY"?[r,...r.getElementsByTagName("summary")]:r.getElementsByTagName("summary"))
if(s.textContent.replace(/\s+/g,"")==="元数据"){const d=s.closest("details");d&&!W.has(d)&&(d.open=1,W.set(d,0))}
if(r.tagName==="DD"&&K(r.previousElementSibling))B(r);
for(const t of r.tagName==="DT"?[r,...r.getElementsByTagName("dt")]:r.getElementsByTagName("dt"))
K(t)&&B(t.nextElementSibling);
},
O=new MutationObserver(ms=>{
for(const m of ms){
if(m.target.nodeType===3){
const p=m.target.parentElement,d=p?.closest("dd"),t=p?.closest("dt");
if(d&&K(d.previousElementSibling))B(d);
else if(t&&K(t))B(t.nextElementSibling);
}else for(const n of m.addedNodes)n.nodeType===1&&G(n);
}
}),
U=()=>{E++;G(document)},
I=()=>{
if(!document.body)return addEventListener("DOMContentLoaded",I,{once:1});
G(document);
O.observe(document.body,{childList:1,subtree:1,characterData:1});
addEventListener("popstate",U);
addEventListener("hashchange",U);
};
I();
})();
