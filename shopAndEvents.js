(function () {
  'use strict';

  function ready() {
    if (!window.GameState) {
      console.error('shopAndEvents requires window.GameState');
      return;
    }

    const gs = window.GameState;
    const state = gs.state;
    state.shopEvents = state.shopEvents || {};
    state.shopEvents.launch = state.shopEvents.launch || {
      purchased: {},
      dailySupplyDate: null,
      inventory: { speed5: 0, speed15: 0, staminaRefills: 0 },
      crownBonusClaimed: false,
      growthClaimed: []
    };

    const launch = state.shopEvents.launch;
    launch.purchased = launch.purchased || {};
    launch.inventory = launch.inventory || { speed5: 0, speed15: 0, staminaRefills: 0 };
    launch.growthClaimed = launch.growthClaimed || [];
    launch.login = launch.login || { startDate: null, streak: 0, lastClaimDate: null };

    const eventsPanel = document.getElementById('events-panel');
    if (!eventsPanel) return;

    const packs = [
      { id: 'starter', name: 'Starter Pack', price: '$0.99', crowns: 500, cash: 50000, speed15: 2, staminaRefills: 1, oneTime: true },
      { id: 'growth', name: 'Growth Fund', price: '$4.99', crowns: 2000, oneTime: true },
      { id: 'daily', name: 'Daily Syndicate Supply', price: '$1.99', crowns: 300, cash: 25000, staminaRefills: 2 }
    ];
    const crownBundles = [
      { crowns: 300, price: '$2.99' },
      { crowns: 1200, price: '$9.99' },
      { crowns: 3000, price: '$19.99' },
      { crowns: 6500, price: '$39.99', firstTimeBonus: true }
    ];
    const growthMilestones = [
      { hq: 2, crowns: 500, cash: 25000 },
      { hq: 3, crowns: 750, cash: 50000 },
      { hq: 5, crowns: 1500, cash: 100000 }
    ];

    function toast(message) {
      let toastElement = document.getElementById('toast');
      if (!toastElement) {
        toastElement = document.createElement('div');
        toastElement.id = 'toast';
        toastElement.className = 'toast';
        document.body.appendChild(toastElement);
      }
      toastElement.textContent = message;
      toastElement.classList.add('show');
      clearTimeout(toastElement._hideTimer);
      toastElement._hideTimer = setTimeout(() => toastElement.classList.remove('show'), 2200);
    }

    function saveAndUpdate(message) {
      gs.saveState();
      window.dispatchEvent(new CustomEvent('gamestate-changed'));
      if (message) toast(message);
      render();
    }

    function todayKey() {
      const date = new Date();
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function dayDifference(a, b) {
      const oneDay = 86400000;
      return Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / oneDay);
    }

    const loginRewards = [
      { cash: 10000, label: '$10,000 Cash' },
      { gems: 100, label: '100 Crowns' },
      { staminaRefills: 1, label: '1 Stamina Refill' },
      { cash: 25000, label: '$25,000 Cash' },
      { gems: 250, label: '250 Crowns' },
      { speed15: 1, label: '1x 15m Speed-Up' },
      { gems: 500, cash: 50000, label: '500 Crowns · $50,000 Cash' }
    ];

    function loginStatus() {
      const today = todayKey();
      if (!launch.login.startDate) launch.login.startDate = today;
      if (launch.login.lastClaimDate) {
        const diff = dayDifference(launch.login.lastClaimDate, today);
        if (diff > 1) launch.login.streak = 0;
      }
      const claimedToday = launch.login.lastClaimDate === today;
      const dayIndex = claimedToday ? ((launch.login.streak - 1) % 7) : (launch.login.streak % 7);
      return { today, claimedToday, dayIndex: Math.min(6, Math.max(0, dayIndex)) };
    }

    function updateLoginBadge() {
      const hudEvents = document.getElementById('shop-events-nav');
      if (!hudEvents) return;
      let badge = hudEvents.querySelector('.shop-unclaimed-badge');
      const unclaimed = !loginStatus().claimedToday;
      if (unclaimed && !badge) {
        badge = document.createElement('span');
        badge.className = 'nav-badge visible shop-unclaimed-badge';
        hudEvents.style.position = 'relative';
        hudEvents.appendChild(badge);
      }
      if (badge) badge.classList.toggle('visible', unclaimed);
      if (badge && !unclaimed) badge.remove();
    }

    function claimDailyLogin() {
      const status = loginStatus();
      if (status.claimedToday) {
        toast('Today’s reward already claimed');
        return;
      }
      const day = launch.login.lastClaimDate ? (launch.login.streak % 7) : 0;
      const reward = loginRewards[day];
      if (reward.cash) addResource('cash', reward.cash);
      if (reward.gems) addResource('gems', reward.gems);
      if (reward.staminaRefills) launch.inventory.staminaRefills += reward.staminaRefills;
      if (reward.speed15) launch.inventory.speed15 += reward.speed15;
      launch.login.streak = (launch.login.streak % 7) + 1;
      launch.login.lastClaimDate = status.today;
      saveAndUpdate(`+${reward.label}`);
      updateLoginBadge();
    }

    function renderDailyLogin() {
      const container = document.getElementById('daily-login-streak');
      if (!container) return;
      const status = loginStatus();
      container.innerHTML = `
        <div class="daily-login-heading"><strong>Daily Login Streak</strong><span>Day ${status.claimedToday ? status.dayIndex + 1 : (launch.login.streak % 7) + 1}</span></div>
        <div class="daily-login-grid">${loginRewards.map((reward, index) => `
          <div class="daily-login-day ${index === (status.claimedToday ? status.dayIndex - 1 : launch.login.streak % 7) ? 'current' : ''} ${status.claimedToday && index < status.dayIndex ? 'claimed' : ''}">
            <b>Day ${index + 1}</b><small>${reward.label}</small>
          </div>`).join('')}</div>
        <button class="shop-buy daily-login-claim" ${status.claimedToday ? 'disabled' : ''}>${status.claimedToday ? 'CLAIMED' : 'CLAIM'}</button>`;
      container.querySelector('.daily-login-claim').addEventListener('click', claimDailyLogin);
    }

    function addResource(resource, amount) {
      if (resource === 'stamina') {
        state.resources.stamina = Math.min(gs.STAMINA_MAX, (state.resources.stamina || 0) + amount);
      } else {
        gs.addResource(resource, amount);
      }
    }

    function render() {
      renderPacks();
      renderCrowns();
      renderSpend();
      renderEvents();
    }

    function packCard(pack) {
      const purchased = !!launch.purchased[pack.id];
      const dailyClaimed = pack.id === 'daily' && launch.dailySupplyDate === todayKey();
      const unavailable = (pack.oneTime && purchased) || dailyClaimed;
      const details = [
        pack.crowns ? `${pack.crowns.toLocaleString()} Crowns` : null,
        pack.cash ? `$${pack.cash.toLocaleString()} Cash` : null,
        pack.speed15 ? `${pack.speed15}x 15m Speed-Ups` : null,
        pack.staminaRefills ? `${pack.staminaRefills}x Stamina Refill${pack.staminaRefills > 1 ? 's' : ''}` : null
      ].filter(Boolean).join(' · ');
      return `<article class="shop-card">
        <div class="shop-card-heading"><strong>${pack.name}</strong><span>${pack.price}</span></div>
        <p>${details || '2,000 Crowns + HQ milestone payouts'}</p>
        ${pack.id === 'growth' ? '<div class="shop-milestones">Milestones: HQ 2 · HQ 3 · HQ 5</div>' : ''}
        <button class="shop-buy" data-pack="${pack.id}" ${unavailable ? 'disabled' : ''}>${unavailable ? 'PURCHASED' : 'BUY'}</button>
      </article>`;
    }

    function renderPacks() {
      const container = document.getElementById('shop-packs');
      if (!container) return;
      container.innerHTML = packs.map(packCard).join('');
      container.querySelectorAll('[data-pack]').forEach((button) => {
        button.addEventListener('click', () => purchasePack(button.dataset.pack));
      });
    }

    function purchasePack(id) {
      const pack = packs.find((entry) => entry.id === id);
      if (!pack) return;
      if (pack.oneTime && launch.purchased[id]) {
        toast('Already purchased');
        return;
      }
      if (id === 'daily' && launch.dailySupplyDate === todayKey()) {
        toast('Daily supply already purchased');
        return;
      }

      if (pack.crowns) addResource('gems', pack.crowns);
      if (pack.cash) addResource('cash', pack.cash);
      if (pack.speed15) launch.inventory.speed15 = (launch.inventory.speed15 || 0) + pack.speed15;
      if (pack.staminaRefills) launch.inventory.staminaRefills = (launch.inventory.staminaRefills || 0) + pack.staminaRefills;
      if (pack.oneTime) launch.purchased[id] = true;
      if (id === 'daily') launch.dailySupplyDate = todayKey();
      saveAndUpdate(`${pack.name} purchased`);
    }

    function renderCrowns() {
      const container = document.getElementById('shop-crowns');
      if (!container) return;
      container.innerHTML = `<div class="shop-crown-grid">${crownBundles.map((bundle) => `
        <article class="shop-card crown-card">
          ${bundle.firstTimeBonus ? '<span class="shop-badge">+First-Time Bonus</span>' : ''}
          <div class="crown-count">♛ ${bundle.crowns.toLocaleString()}</div>
          <strong>Crowns</strong>
          <button class="shop-buy" data-crowns="${bundle.crowns}" data-bonus="${bundle.firstTimeBonus ? '1' : '0'}">${bundle.price}</button>
        </article>`).join('')}</div>`;
      container.querySelectorAll('[data-crowns]').forEach((button) => {
        button.addEventListener('click', () => {
          const base = Number(button.dataset.crowns);
          let granted = base;
          if (button.dataset.bonus === '1' && !launch.crownBonusClaimed) {
            granted += base;
            launch.crownBonusClaimed = true;
          }
          addResource('gems', granted);
          saveAndUpdate(`+${granted.toLocaleString()} Crowns`);
        });
      });
    }

    function spendCrowns(cost, onAfford, label) {
      if ((state.resources.gems || 0) < cost) {
        toast('Not enough Crowns');
        return;
      }
      state.resources.gems -= cost;
      onAfford();
      saveAndUpdate(label);
    }

    function renderSpend() {
      const container = document.getElementById('shop-spend');
      if (!container) return;
      container.innerHTML = `
        <div class="shop-spend-grid">
          <article class="shop-card"><strong>Refill +60 Stamina</strong><p>Instant stamina top-up</p><button class="shop-buy" data-spend="stamina">100 Crowns</button></article>
          <article class="shop-card"><strong>1x 5m Speed-Up</strong><p>Inventory: ${launch.inventory.speed5 || 0}</p><button class="shop-buy" data-spend="speed5">50 Crowns</button></article>
          <article class="shop-card"><strong>1x 15m Speed-Up</strong><p>Inventory: ${launch.inventory.speed15 || 0}</p><button class="shop-buy" data-spend="speed15">120 Crowns</button></article>
          <article class="shop-card"><strong>$50,000 Cash Crate</strong><p>Instant cash grant</p><button class="shop-buy" data-spend="cashcrate">150 Crowns</button></article>
        </div>`;
      container.querySelector('[data-spend="stamina"]').addEventListener('click', () => spendCrowns(100, () => addResource('stamina', 60), '+60 Stamina'));
      container.querySelector('[data-spend="speed5"]').addEventListener('click', () => spendCrowns(50, () => launch.inventory.speed5 = (launch.inventory.speed5 || 0) + 1, '5m Speed-Up purchased'));
      container.querySelector('[data-spend="speed15"]').addEventListener('click', () => spendCrowns(120, () => launch.inventory.speed15 = (launch.inventory.speed15 || 0) + 1, '15m Speed-Up purchased'));
      container.querySelector('[data-spend="cashcrate"]').addEventListener('click', () => spendCrowns(150, () => addResource('cash', 50000), '$50,000 Cash Crate purchased'));
    }

    function renderEvents() {
      const container = document.getElementById('shop-events');
      if (!container) return;
      const growthPurchased = !!launch.purchased.growth;
      const milestoneHtml = growthMilestones.map((milestone) => {
        const unlocked = growthPurchased && (state.progression.hqLevel || 1) >= milestone.hq;
        const claimed = launch.growthClaimed.includes(milestone.hq);
        return `<article class="shop-card">
          <strong>HQ ${milestone.hq} Milestone</strong>
          <p>${milestone.crowns.toLocaleString()} Crowns · $${milestone.cash.toLocaleString()} Cash</p>
          <button class="shop-buy" data-growth="${milestone.hq}" ${!unlocked || claimed ? 'disabled' : ''}>${claimed ? 'CLAIMED' : unlocked ? 'CLAIM' : 'LOCKED'}</button>
        </article>`;
      }).join('');
      container.innerHTML = `<div id="daily-login-streak" class="daily-login"></div><h3>Growth Fund Milestones</h3><div class="shop-spend-grid">${milestoneHtml}</div>`;
      renderDailyLogin();
      container.querySelectorAll('[data-growth]').forEach((button) => {
        button.addEventListener('click', () => {
          const hq = Number(button.dataset.growth);
          const milestone = growthMilestones.find((entry) => entry.hq === hq);
          if (!milestone || launch.growthClaimed.includes(hq) || !launch.purchased.growth || (state.progression.hqLevel || 1) < hq) return;
          addResource('gems', milestone.crowns);
          addResource('cash', milestone.cash);
          launch.growthClaimed.push(hq);
          saveAndUpdate(`HQ ${hq} milestone claimed`);
        });
      });
    }

    function buildModal() {
      eventsPanel.innerHTML = `
        <div class="shop-modal-header">
          <h2>Shop & Events</h2>
        </div>
        <div class="shop-tabs" role="tablist">
          <button class="shop-tab active" data-tab="packs">Packs</button>
          <button class="shop-tab" data-tab="crowns">Crowns</button>
          <button class="shop-tab" data-tab="spend">Stamina &amp; Speed-Ups</button>
          <button class="shop-tab" data-tab="events">Events</button>
        </div>
        <div class="shop-scroll">
          <section class="shop-tab-panel active" data-panel="packs"><div id="shop-packs" class="shop-pack-list"></div></section>
          <section class="shop-tab-panel" data-panel="crowns"><div id="shop-crowns"></div></section>
          <section class="shop-tab-panel" data-panel="spend"><div id="shop-spend"></div></section>
          <section class="shop-tab-panel" data-panel="events"><div id="shop-events"></div></section>
        </div>`;

      eventsPanel.querySelectorAll('.shop-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
          eventsPanel.querySelectorAll('.shop-tab').forEach((item) => item.classList.toggle('active', item === tab));
          eventsPanel.querySelectorAll('.shop-tab-panel').forEach((panel) => panel.classList.toggle('active', panel.dataset.panel === tab.dataset.tab));
        });
      });
    }

    buildModal();

    const style = document.createElement('style');
    style.textContent = `
      #events-panel { overflow:hidden; padding:0; }
      .shop-modal-header { display:flex; align-items:center; justify-content:space-between; padding:12px 14px 8px; }
      .shop-modal-header h2 { margin:0!important; }
      .shop-tabs { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px; padding:0 10px 8px; }
      .shop-tab { min-height:44px; border:1px solid rgba(148,163,184,.28); border-radius:8px; background:#172033; color:#cbd5e1; font-size:.62rem; font-weight:800; cursor:pointer; }
      .shop-tab.active { background:#334155; border-color:#fbbf24; color:#fff; }
      .shop-scroll { height:calc(100% - 104px); overflow-y:auto; overscroll-behavior:contain; padding:8px 10px 14px; }
      .shop-tab-panel { display:none; }
      .shop-tab-panel.active { display:block; }
      .shop-pack-list,.shop-spend-grid { display:grid; gap:8px; }
      .shop-card { position:relative; display:grid; gap:7px; padding:12px; border:1px solid rgba(148,163,184,.28); border-radius:12px; background:rgba(30,41,59,.82); color:#e2e8f0; }
      .shop-card p,.shop-milestones { color:#94a3b8; font-size:.72rem; line-height:1.35; }
      .shop-card-heading { display:flex; justify-content:space-between; gap:8px; }
      .shop-card-heading strong { color:#fff; }
      .shop-card-heading span { color:#facc15; font-weight:900; white-space:nowrap; }
      .shop-buy { min-height:48px; border:1px solid #f59e0b; border-radius:9px; background:linear-gradient(135deg,#b45309,#dc2626); color:#fff; font-weight:900; letter-spacing:.5px; cursor:pointer; }
      .shop-buy:disabled { border-color:#475569; background:#334155; color:#94a3b8; opacity:.85; }
      .shop-crown-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
      .crown-card { text-align:center; }
      .crown-count { font-size:1.15rem; font-weight:900; color:#facc15; }
      .shop-badge { justify-self:start; padding:3px 6px; border-radius:999px; background:#7c2d12; color:#fed7aa; font-size:.58rem; font-weight:900; }
      .daily-login { display:grid; gap:8px; padding:10px; margin-bottom:10px; border:1px solid rgba(250,204,21,.38); border-radius:12px; background:rgba(120,53,15,.22); }
      .daily-login-heading { display:flex; justify-content:space-between; color:#fef3c7; }
      .daily-login-heading span { color:#facc15; font-weight:900; }
      .daily-login-grid { display:grid; grid-template-columns:repeat(7,minmax(58px,1fr)); gap:5px; overflow-x:auto; padding-bottom:3px; }
      .daily-login-day { display:grid; gap:3px; min-height:68px; padding:6px 4px; text-align:center; border:1px solid rgba(148,163,184,.28); border-radius:8px; background:#1e293b; }
      .daily-login-day b { font-size:.62rem; color:#fff; }
      .daily-login-day small { font-size:.52rem; color:#cbd5e1; }
      .daily-login-day.current { border-color:#facc15; box-shadow:0 0 12px rgba(250,204,21,.22); }
      .daily-login-day.claimed { opacity:.55; }
      .daily-login-claim { background:linear-gradient(135deg,#eab308,#f97316)!important; border-color:#fde047!important; color:#111827!important; }
      @media (max-width:520px) { #events-panel { left:8px; width:calc(100vw - 16px); } .shop-tabs { grid-template-columns:repeat(2,minmax(0,1fr)); } .shop-scroll { height:calc(100% - 148px); } }
    `;
    document.head.appendChild(style);

    const hudEvents = document.createElement('button');
    hudEvents.className = 'action-btn';
    hudEvents.id = 'shop-events-nav';
    hudEvents.type = 'button';
    hudEvents.textContent = 'SHOP / EVENTS';
    hudEvents.addEventListener('click', () => eventsPanel.classList.toggle('open'));
    const hudBottom = document.getElementById('hud-bottom');
    if (hudBottom) hudBottom.appendChild(hudEvents);
    updateLoginBadge();

    window.ShopAndEvents = {
      grantLedger: () => false,
      showReport: () => {},
      render
    };

    render();

    const reportClose = document.getElementById('report-close');
    if (reportClose) reportClose.addEventListener('click', () => document.getElementById('report-drawer').classList.remove('open'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
