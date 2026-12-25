(function () {
  'use strict';

  function ready() {
    if (!window.GameState) {
      console.error('baseSystems requires window.GameState');
      return;
    }

    const gs = window.GameState;
    const state = gs.state;
    state.baseSystems = state.baseSystems || {};
    state.baseSystems.chopShop = state.baseSystems.chopShop || { accruedCash: 0, lastTickAt: Date.now() };
    state.baseSystems.hqUpgrade = state.baseSystems.hqUpgrade || null;
    state.baseSystems.rig = state.baseSystems.rig || { parts: state.activeRig.parts || 0 };

    const basePanel = document.getElementById('base-panel');
    const viewport = document.getElementById('viewport');
    const viewToggle = document.getElementById('base-view-toggle');
    let activeView = 'world';

    function formatTime(ms) {
      const seconds = Math.max(0, Math.ceil(ms / 1000));
      const minutes = Math.floor(seconds / 60);
      return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
    }

    function syncHUD() {
      document.getElementById('cash-val').textContent = '$' + Math.floor(state.resources.cash).toLocaleString();
      document.getElementById('gems-val').textContent = Math.floor(state.resources.gems).toLocaleString();
      document.getElementById('stamina-val').textContent = `${Math.floor(state.resources.stamina)}/${gs.STAMINA_MAX}`;
      document.getElementById('hq-val').textContent = state.progression.hqLevel;
      document.getElementById('vip-val').textContent = state.progression.vipLevel;
    }

    function setView(view) {
      activeView = view;
      const isBase = view === 'base';
      basePanel.classList.toggle('open', isBase);
      viewport.style.visibility = isBase ? 'hidden' : 'visible';
      viewToggle.textContent = isBase ? 'WORLD MAP' : 'BASE';
      if (!isBase && typeof window.updateMapTransform === 'function') window.updateMapTransform();
    }

    viewToggle.addEventListener('click', () => setView(activeView === 'world' ? 'base' : 'world'));

    function accrueChopCash() {
      const now = Date.now();
      const elapsedHours = Math.max(0, now - state.baseSystems.chopShop.lastTickAt) / 3600000;
      state.baseSystems.chopShop.accruedCash += elapsedHours * 900;
      state.baseSystems.chopShop.lastTickAt = now;
    }

    function refreshBasePanel() {
      accrueChopCash();
      const now = Date.now();
      const hqTimer = state.baseSystems.hqUpgrade;
      document.getElementById('hq-status').textContent = hqTimer && hqTimer.endsAt > now
        ? `Upgrade in progress · ${formatTime(hqTimer.endsAt - now)}`
        : `Level ${state.progression.hqLevel}`;
      document.getElementById('chop-claim-bubble').textContent = `Claim ${Math.floor(state.baseSystems.chopShop.accruedCash).toLocaleString()}`;
      document.getElementById('rig-status').textContent = `Level ${state.activeRig.level} · ${state.activeRig.parts} parts · ${state.activeRig.installedSkin}`;
      document.getElementById('training-status').textContent =
        (state.timers.trainQueue || []).length ? `${state.timers.trainQueue.length} training job(s) queued` : 'No active training';
    }

    document.getElementById('hq-upgrade').addEventListener('click', () => {
      const timer = state.baseSystems.hqUpgrade;
      if (timer && timer.endsAt > Date.now()) return;
      const cashCost = 25000 * state.progression.hqLevel;
      const steelCost = 500 * state.progression.hqLevel;
      if (state.resources.cash < cashCost || state.resources.steel < steelCost) return;
      state.resources.cash -= cashCost;
      state.resources.steel -= steelCost;
      state.baseSystems.hqUpgrade = { endsAt: Date.now() + 5 * 60 * 1000, targetLevel: state.progression.hqLevel + 1 };
      gs.saveState();
      refreshBasePanel();
    });

    document.getElementById('hq-speedup').addEventListener('click', () => {
      if (!state.baseSystems.hqUpgrade || state.resources.gems < 10) return;
      state.resources.gems -= 10;
      state.baseSystems.hqUpgrade.endsAt = Date.now();
      gs.saveState();
      refreshBasePanel();
    });

    document.getElementById('chop-claim-bubble').addEventListener('click', () => {
      accrueChopCash();
      const amount = Math.floor(state.baseSystems.chopShop.accruedCash);
      if (amount > 0) gs.addResource('cash', amount);
      state.baseSystems.chopShop.accruedCash = 0;
      state.baseSystems.chopShop.lastTickAt = Date.now();
      gs.saveState();
      refreshBasePanel();
    });

    document.getElementById('chop-raid').addEventListener('click', () => {
      if (!gs.spendResource('stamina', 8)) return;
      state.activeRig.parts += 2;
      gs.saveState();
      refreshBasePanel();
    });

    document.querySelectorAll('[data-train]').forEach((button) => {
      button.addEventListener('click', () => {
        const troop = button.dataset.train;
        if (!state.troops[troop]) return;
        const timer = { troop, count: 10, endsAt: Date.now() + 2 * 60 * 1000 };
        state.timers.trainQueue.push(timer);
        gs.saveState();
        refreshBasePanel();
      });
    });

    document.getElementById('rig-upgrade').addEventListener('click', () => {
      if (state.activeRig.parts < 5) return;
      state.activeRig.parts -= 5;
      state.activeRig.level += 1;
      gs.saveState();
      refreshBasePanel();
    });

    document.getElementById('rig-f2p').addEventListener('click', () => {
      state.activeRig.installedSkin = 'standard';
      gs.saveState();
      refreshBasePanel();
    });

    document.getElementById('rig-premium').addEventListener('click', () => {
      if (!gs.spendResource('gems', 250)) return;
      if (!state.activeRig.ownedSkins.some((skin) => skin.id === 'neon')) {
        state.activeRig.ownedSkins.push({ id: 'neon', name: 'Neon', accent: '#37e9ff', marchSpeedBonus: 2, atkBonus: 1 });
      }
      state.activeRig.installedSkin = 'neon';
      gs.saveState();
      refreshBasePanel();
    });

    const worldDrawer = document.getElementById('world-drawer');
    const worldDrawerTitle = document.getElementById('world-drawer-title');
    const worldDrawerDesc = document.getElementById('world-drawer-desc');
    const worldDrawerAction = document.getElementById('world-drawer-action');
    let currentWorldEntity = null;

    function openWorldDrawer(entity) {
      currentWorldEntity = entity;
      const ws = gs.WorldSystems;
      worldDrawerTitle.textContent = entity.dataset.title || entity.id;
      if (entity.id === 'casino') {
        worldDrawerDesc.textContent = ws ? ws.state.bunkers.map((b) => `${b.name}: ${b.status}`).join(' · ') : 'Casino bunkers';
        worldDrawerAction.textContent = 'Capture Next Bunker';
      } else if (entity.id === 'squad') {
        worldDrawerDesc.textContent = 'PvE target · 10 stamina';
        worldDrawerAction.textContent = 'Attack';
      } else if (entity.id === 'convoy') {
        worldDrawerDesc.textContent = 'Convoy heist · 20 stamina';
        worldDrawerAction.textContent = 'Heist';
      } else if (entity.id === 'fuel-pit') {
        worldDrawerDesc.textContent = 'Gather fuel reserves.';
        worldDrawerAction.textContent = 'Gather Fuel';
      } else if (entity.id === 'steel-salvage') {
        worldDrawerDesc.textContent = 'Gather steel reserves.';
        worldDrawerAction.textContent = 'Gather Steel';
      } else if (entity.id === 'gate-1') {
        worldDrawerDesc.textContent = 'Gate 1 · HQ level 3 required';
        worldDrawerAction.textContent = 'Unlock';
      } else {
        worldDrawerDesc.textContent = entity.dataset.desc || '';
        worldDrawerAction.textContent = 'Inspect';
      }
      worldDrawer.classList.add('open');
    }

    window.addEventListener('click', (event) => {
      const entity = event.target.closest('.map-entity');
      if (!entity || !['casino', 'squad', 'convoy', 'fuel-pit', 'steel-salvage', 'gate-1'].includes(entity.id)) return;
      event.preventDefault();
      event.stopPropagation();
      openWorldDrawer(entity);
    }, true);

    document.getElementById('world-drawer-close').addEventListener('click', () => worldDrawer.classList.remove('open'));
    worldDrawerAction.addEventListener('click', () => {
      if (!currentWorldEntity || !gs.WorldSystems) return;
      const ws = gs.WorldSystems;
      if (currentWorldEntity.id === 'casino') ws.captureNextBunker();
      if (currentWorldEntity.id === 'squad') ws.attackHitSquadTarget();
      if (currentWorldEntity.id === 'convoy') ws.runConvoyHeist();
      if (currentWorldEntity.id === 'fuel-pit') ws.collectNode('fuel');
      if (currentWorldEntity.id === 'steel-salvage') ws.collectNode('steel');
      if (currentWorldEntity.id === 'gate-1') ws.unlockGate1();
      worldDrawer.classList.remove('open');
      syncHUD();
      refreshBasePanel();
    });

    setInterval(() => {
      const timer = state.baseSystems.hqUpgrade;
      if (timer && timer.endsAt <= Date.now()) {
        state.progression.hqLevel = timer.targetLevel;
        state.baseSystems.hqUpgrade = null;
        gs.saveState();
      }
      (state.timers.trainQueue || []).forEach((timer) => {
        if (timer.endsAt <= Date.now() && !timer.completed) {
          const troop = state.troops[timer.troop];
          troop.countByTier[troop.activeTier] += timer.count;
          timer.completed = true;
        }
      });
      state.timers.trainQueue = (state.timers.trainQueue || []).filter((timer) => !timer.completed);
      accrueChopCash();
      gs.applyStaminaCatchUp();
      gs.saveState();
      syncHUD();
      refreshBasePanel();
    }, 1000);

    syncHUD();
    refreshBasePanel();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
