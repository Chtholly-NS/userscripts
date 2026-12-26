// ==UserScript==
// @name         Steam 库存市场跳转
// @namespace    https://github.com/Chtholly-NS/userscripts
// @version      1.0.0
// @description  Steam 库存页物品名称后加「市场」按钮，进库存即读取全部商品数据预拼链接，点击直达带成色参数的市场价格页
// @match        https://steamcommunity.com/profiles/*/inventory*
// @match        https://steamcommunity.com/id/*/inventory*
// @updateURL    https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/steam-inventory-market-link.user.js
// @downloadURL  https://raw.githubusercontent.com/Chtholly-NS/userscripts/main/steam-inventory-market-link.user.js
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const WEAR_TAG = {
    'Factory New': 'WearCategory0', 'Minimal Wear': 'WearCategory1',
    'Field-Tested': 'WearCategory2', 'Well-Worn': 'WearCategory3',
    'Battle-Scarred': 'WearCategory4'
  };

  // 进库存立刻读页面里全部商品：中文名 -> 市场链接
  const links = new Map();

  function collect() {
    try {
      const contexts = window.g_ActiveUser && window.g_ActiveUser.rgContexts;
      if (!contexts) return;
      for (const appid of Object.keys(contexts)) {
        for (const ctxid of Object.keys(contexts[appid])) {
          const assets = contexts[appid][ctxid].inventory
            && contexts[appid][ctxid].inventory.m_rgAssets;
          if (!assets) continue;
          for (const assetid of Object.keys(assets)) {
            const desc = assets[assetid].description;
            if (!desc || !desc.name || !desc.market_hash_name) continue;
            const hash = desc.market_hash_name;
            let query = '';
            const wear = hash.match(/\((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/);
            if (wear) {
              query = '?category_Exterior=' + WEAR_TAG[wear[1]]
                + (/StatTrak/.test(hash) ? '&category_Quality=strange'
                  : /^Souvenir/.test(hash) ? '&category_Quality=tournament' : '')
                + '&appid=' + appid;
            }
            const link = 'https://steamcommunity.com/market/listings/' + appid + '/'
              + encodeURIComponent(hash) + query;
            const key = desc.name + '|' + hash;
            links.set(key, link);
            if (!links.has(desc.name)) links.set(desc.name, link);
          }
        }
      }
    } catch (e) {}
  }

  function addButton(nameEl) {
    const clone = nameEl.cloneNode(true);
    clone.querySelectorAll('.inv-market-link-btn').forEach(el => el.remove());
    const name = clone.textContent.trim();
    if (!name) return;
    let btn = nameEl.querySelector('.inv-market-link-btn');
    if (!btn) {
      btn = document.createElement('a');
      btn.className = 'inv-market-link-btn';
      btn.textContent = '市场 ↗';
      btn.target = '_blank';
      btn.rel = 'noopener';
      btn.style.cssText = 'margin-left:10px;padding:2px 10px;font-size:13px;color:#fff;'
        + 'background:#5c7e10;border-radius:3px;text-decoration:none;vertical-align:middle;cursor:pointer;';
      nameEl.appendChild(btn);
    }
    let wear = '';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const m = node.textContent.match(/外观[:：]\s*(\S+)/);
      if (m) { wear = m[1].trim(); break; }
    }
    const WEAR_CN = { '崭新出厂': 'Factory New', '略有磨损': 'Minimal Wear', '久经沙场': 'Field-Tested', '破损不堪': 'Well-Worn', '战痕累累': 'Battle-Scarred' };
    let link = null;
    if (wear && WEAR_CN[wear]) {
      for (const [k, v] of links) {
        if (k.startsWith(name + '|') && k.endsWith('(' + WEAR_CN[wear] + ')')) { link = v; break; }
      }
    }
    if (!link) link = links.get(name);
    btn.href = link || 'https://steamcommunity.com/market/search?appid=730&q=' + encodeURIComponent(name);
    btn.title = link ? '打开市场价格页：' + name : '没读到这件数据：' + name;
  }

  function scan() {
    collect();
    document.querySelectorAll('h1').forEach(el => { if (el.textContent.trim()) addButton(el); });
  }

  let timer = null;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(scan, 100);
  }).observe(document.body, { childList: true, subtree: true });

  scan();
})();
