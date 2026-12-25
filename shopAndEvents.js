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
    state.shopEvents.pass = state.shopEvents.pass || { xp: 0, paidUnlocked: false, claimedFree: [], claimedPaid: [] };
    state.shopEvents.bundles = state.shopEvents.bundles || {};
    state.shopEvents.login = state.shopEvents.login || { startDate: null, claimedDays: [] };
    state.shopEvents.quests = state.shopEvents.quests || {};

    const eventsPanel = document.getElementById('events-panel');
    const reportDrawer = document.getElementById('report-drawer');
    if (!reportDrawer) return;

    const bundles = [
      { id: 'starter-099', price: '$0.99', label: 'Starter Cache', gems: 500, cash: 50000 },
      { id: 'starter-299', price: '$2.99', label: 'Starter Crate', gems: 1800, cash: 150000 },
      { id: 'vehicle-299', price: '$2.99', label: 'Vehicle Skin Kit', skin: 'neon' },
      { id: 'starter-499', price: '$4.99', label: 'Syndicate Starter', gems: 3500, cash: 300000 },
      { id: 'vehicle-499', price: '$4.99', label: 'Premium Vehicle Skin', skin: 'gold' }
    ];

    const questDefs = [
      { id: 'collect-cash', name: 'Collect 25,000 cash', target: 25000, progressKey: 'cashCollected' },
      { id: 'spend-stamina', name: 'Spend 30 stamina', target: 30, progressKey: 'staminaSpent' },
      { id: 'run-heist', name: 'Complete 1 convoy heist', target: 1, progressKey: 'heists' },
      { id: 'capture-bunker', name: 'Capture 1 casino bunker', target: 1, progressKey: 'bunkers' },
      { id: 'upgrade-hq', name: 'Complete 1 HQ upgrade', target: 1, progressKey: 'hqUpgrades' }
    ];

    function grantLedger(transactionId, grants) {
      state.shopEvents.ledger = state.shopEvents.ledger || [];
      if (state.shopEvents.ledger.some((entry) => entry.id === transactionId)) return false;
      Object.keys(grants).forEach((key) => {
        if (key === 'gems' || key === 'cash' || key === 'steel' || key === 'fuel' || key === 'stamina') {
          state.resources[key] = (state.resources[key] || 0) + grants[key];
        }
        if (key === 'skin') {
          if (!state.activeRig.ownedSkins.some((skin) => skin.id === grants[key])) {
            state.activeRig.ownedSkins.push({
              id: grants[key],
              name: grants[key] === 'gold' ? 'Gold' : 'Neon',
              accent: grants[key] === 'gold' ? '#fbbf24' : '#37e9ff',
              marchSpeedBonus: grants[key] === 'gold' ? 4 : 2,
              atkBonus: grants[key] === 'gold' ? 3 : 1
            });
          }
        }
      });
      state.shopEvents.ledger.push({ id: transactionId, grants, grantedAt: Date.now() });
      gs.saveState();
      return true;
    }

    function ensureLogin() {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (!state.shopEvents.login.startDate) state.shopEvents.login.startDate = today.getTime();
      const elapsedDays = Math.floor((today.getTime() - state.shopEvents.login.startDate) / 86400000);
      const dayIndex = Math.min(6, Math.max(0, elapsedDays));
      return dayIndex;
    }

    function ensureQuests() {
      questDefs.forEach((quest) => {
        state.shopEvents.quests[quest.id] = state.shopEvents.quests[quest.id] || { progress: 0, claimed: false };
      });
    }

    function renderLogin() {
      const container = document.getElementById('login-list');
      const dayIndex = ensureLogin();
      container.innerHTML = '';
      for (let day = 0; day < 7; day++) {
        const claimed = state.shopEvents.login.claimedDays.includes(day);
        const row = document.createElement('div');
        row.className = `event-row${claimed ? ' claimed' : ''}`;
        row.textContent = `Day ${day + 1} · ${day === 6 ? 'Legendary cache' : `${100 + day * 50} gems`}`;
        if (day === dayIndex && !claimed) {
          const button = document.createElement('button');
          button.className = 'action-btn';
          button.textContent = 'Claim';
          button.addEventListener('click', () => {
            grantLedger(`login-${day}-${state.shopEvents.login.startDate}`, day === 6 ? { gems: 500, cash: 100000 } : { gems: 100 + day * 50 });
            state.shopEvents.login.claimedDays.push(day);
            gs.saveState();
            renderLogin();
          });
          row.appendChild(button);
        }
        container.appendChild(row);
      }
    }

    function renderQuests() {
      ensureQuests();
      const container = document.getElementById('quest-list');
      container.innerHTML = '';
      questDefs.forEach((quest) => {
        const questState = state.shopEvents.quests[quest.id];
        const row = document.createElement('div');
        row.className = `event-row${questState.claimed ? ' claimed' : ''}`;
        row.textContent = `${quest.name} · ${Math.min(questState.progress, quest.target)}/${quest.target}`;
        if (questState.progress >= quest.target && !questState.claimed) {
          const button = document.createElement('button');
          button.className = 'action-btn';
          button.textContent = 'Claim';
          button.addEventListener('click', () => {
            questState.claimed = true;
            grantLedger(`quest-${quest.id}-${new Date().toISOString().slice(0, 10)}`, { gems: 75 });
            gs.saveState();
            renderQuests();
          });
          row.appendChild(button);
        }
        container.appendChild(row);
      });
    }

    function renderBundles() {
      const container = document.getElementById('bundle-list');
      container.innerHTML = '';
      bundles.forEach((bundle) => {
        const row = document.createElement('div');
        row.className = 'event-row';
        row.textContent = `${bundle.label} · ${bundle.price}`;
        const button = document.createElement('button');
        button.className = 'action-btn';
        button.textContent = state.shopEvents.bundles[bundle.id] ? 'Granted' : 'Purchase';
        button.disabled = !!state.shopEvents.bundles[bundle.id];
        button.addEventListener('click', () => {
          const grants = {};
          if (bundle.gems) grants.gems = bundle.gems;
          if (bundle.cash) grants.cash = bundle.cash;
          if (bundle.skin) grants.skin = bundle.skin;
          if (grantLedger(`bundle-${bundle.id}`, grants)) {
            state.shopEvents.bundles[bundle.id] = true;
            gs.saveState();
            renderBundles();
          }
        });
        row.appendChild(button);
        container.appendChild(row);
      });
    }

    function renderPass() {
      document.getElementById('pass-summary').textContent =
        `Pass XP ${state.shopEvents.pass.xp} · Paid tier ${state.shopEvents.pass.paidUnlocked ? 'Unlocked' : 'Locked'}`;
    }

    document.getElementById('pass-free-claim').addEventListener('click', () => {
      const level = Math.floor(state.shopEvents.pass.xp / 100);
      if (state.shopEvents.pass.claimedFree.includes(level)) return;
      state.shopEvents.pass.claimedFree.push(level);
      grantLedger(`pass-free-${level}`, { cash: 10000 + level * 1000 });
      gs.saveState();
      renderPass();
    });

    document.getElementById('pass-paid-open').addEventListener('click', () => {
      state.shopEvents.pass.paidUnlocked = !state.shopEvents.pass.paidUnlocked;
      gs.saveState();
      renderPass();
    });

    function showReport(title, content) {
      document.getElementById('report-title').textContent = title;
      document.getElementById('report-content').textContent = content;
      reportDrawer.classList.add('open');
    }

    document.getElementById('report-close').addEventListener('click', () => reportDrawer.classList.remove('open'));

    window.addEventListener('click', (event) => {
      const entity = event.target.closest('.map-entity');
      if (!entity || !['squad', 'convoy', 'casino', 'fuel-pit', 'steel-salvage'].includes(entity.id)) return;
      showReport(
        entity.dataset.title || 'World Report',
        `${entity.dataset.title || entity.id}\nReady for inspect/action.\nUse the target drawer for live actions.`
      );
    });

    window.ShopAndEvents = {
      grantLedger,
      showReport,
      render: () => {
        renderPass();
        renderBundles();
        renderLogin();
        renderQuests();
      }
    };

    const hudEvents = document.createElement('button');
    hudEvents.className = 'action-btn';
    hudEvents.type = 'button';
    hudEvents.textContent = 'SHOP / EVENTS';
    hudEvents.addEventListener('click', () => eventsPanel.classList.toggle('open'));
    document.getElementById('hud-bottom').appendChild(hudEvents);

    renderPass();
    renderBundles();
    renderLogin();
    renderQuests();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
