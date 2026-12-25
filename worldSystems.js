(function () {
  'use strict';

  if (!window.GameState) {
    console.error('worldSystems requires window.GameState');
    return;
  }

  const gs = window.GameState;
  const state = gs.state;
  const now = Date.now();

  state.worldSystems = state.worldSystems || {};
  state.worldSystems.bunkers = state.worldSystems.bunkers || [
    { id: 'casino-north', name: 'North Casino Bunker', status: 'locked', unlockAt: null, buff: { cashProduction: 0.05 } },
    { id: 'casino-vault', name: 'Casino Vault Bunker', status: 'locked', unlockAt: null, buff: { staminaMax: 5 } },
    { id: 'casino-roof', name: 'Casino Roof Bunker', status: 'locked', unlockAt: null, buff: { troopAtk: 0.03 } }
  ];
  state.worldSystems.hitSquad = state.worldSystems.hitSquad || {
    targetsCleared: 0,
    activeTarget: { id: 'dock-rats', name: 'Dock Rats', power: 500, status: 'available', cooldownUntil: null }
  };
  state.worldSystems.nodes = state.worldSystems.nodes || {
    fuelPit: { status: 'available', lastCollectedAt: 0 },
    steelSalvage: { status: 'available', lastCollectedAt: 0 }
  };
  state.worldSystems.convoy = state.worldSystems.convoy || {
    status: 'available',
    heistCount: 0,
    cooldownUntil: null
  };
  state.worldSystems.gate1 = state.worldSystems.gate1 || {
    status: 'locked',
    requiredHQ: 3,
    unlockedAt: null
  };

  function save() {
    gs.saveState();
  }

  function formatDuration(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    return minutes > 0 ? `${minutes}m ${remainder}s` : `${remainder}s`;
  }

  function refreshTimers() {
    const current = Date.now();
    state.worldSystems.bunkers.forEach((bunker) => {
      if (bunker.status === 'unlocking' && bunker.unlockAt && bunker.unlockAt <= current) {
        bunker.status = 'captured';
        bunker.unlockAt = null;
      }
    });
    if (state.worldSystems.convoy.cooldownUntil && state.worldSystems.convoy.cooldownUntil <= current) {
      state.worldSystems.convoy.status = 'available';
      state.worldSystems.convoy.cooldownUntil = null;
    }
    if (state.worldSystems.hitSquad.activeTarget.cooldownUntil && state.worldSystems.hitSquad.activeTarget.cooldownUntil <= current) {
      state.worldSystems.hitSquad.activeTarget.status = 'available';
      state.worldSystems.hitSquad.activeTarget.cooldownUntil = null;
    }
  }

  function bunkerSummary() {
    refreshTimers();
    const bunkers = state.worldSystems.bunkers;
    const captured = bunkers.filter((bunker) => bunker.status === 'captured').length;
    const unlocking = bunkers.filter((bunker) => bunker.status === 'unlocking');
    if (unlocking.length) {
      const next = unlocking.reduce((earliest, bunker) => bunker.unlockAt < earliest.unlockAt ? bunker : earliest);
      return `${captured}/3 captured · ${next.name} unlocks in ${formatDuration(next.unlockAt - Date.now())}`;
    }
    return `${captured}/3 captured`;
  }

  function captureNextBunker() {
    refreshTimers();
    const available = state.worldSystems.bunkers.find((bunker) => bunker.status === 'locked');
    const unlocking = state.worldSystems.bunkers.find((bunker) => bunker.status === 'unlocking');
    if (unlocking) return false;
    if (!available) return false;
    if (!gs.spendResource('stamina', 15)) return false;
    available.status = 'unlocking';
    available.unlockAt = Date.now() + 5 * 60 * 1000;
    save();
    return true;
  }

  function collectNode(resource) {
    const key = resource === 'fuel' ? 'fuelPit' : 'steelSalvage';
    const node = state.worldSystems.nodes[key];
    const cooldown = 10 * 60 * 1000;
    const elapsed = Date.now() - (node.lastCollectedAt || 0);
    if (elapsed < cooldown) return false;
    gs.addResource(resource, resource === 'fuel' ? 180 : 240);
    node.status = 'available';
    node.lastCollectedAt = Date.now();
    save();
    return true;
  }

  function attackHitSquadTarget() {
    refreshTimers();
    const target = state.worldSystems.hitSquad.activeTarget;
    if (target.status !== 'available') return false;
    if (!gs.spendResource('stamina', 10)) return false;
    state.worldSystems.hitSquad.targetsCleared += 1;
    target.status = 'cooldown';
    target.cooldownUntil = Date.now() + 3 * 60 * 1000;
    gs.addResource('cash', 12000);
    save();
    return true;
  }

  function runConvoyHeist() {
    refreshTimers();
    const convoy = state.worldSystems.convoy;
    if (convoy.status !== 'available') return false;
    if (!gs.spendResource('stamina', 20)) return false;
    convoy.status = 'cooldown';
    convoy.cooldownUntil = Date.now() + 8 * 60 * 1000;
    convoy.heistCount += 1;
    gs.addResource('cash', 50000);
    save();
    return true;
  }

  function unlockGate1() {
    refreshTimers();
    const gate = state.worldSystems.gate1;
    if (gate.status === 'unlocked') return true;
    if (state.progression.hqLevel < gate.requiredHQ) return false;
    if (!gs.spendResource('cash', 75000)) return false;
    gate.status = 'unlocked';
    gate.unlockedAt = Date.now();
    save();
    return true;
  }

  function ensureWorldNodes() {
    const worldMap = document.getElementById('world-map');
    if (!worldMap) return;

    const definitions = [
      { id: 'fuel-pit', title: 'Fuel Pit', col: -6, row: 5, footprint: '1x1', asset: 'fuel_pit.png' },
      { id: 'steel-salvage', title: 'Steel Salvage', col: -6, row: -3, footprint: '1x1', asset: 'steel_salvage.png' },
      { id: 'gate-1', title: 'Gate 1', col: 6, row: -3, footprint: '1x1', asset: 'gate1.png' }
    ];

    definitions.forEach((definition) => {
      if (document.getElementById(definition.id)) return;
      const node = document.createElement('div');
      node.id = definition.id;
      node.className = `map-entity footprint-${definition.footprint.replace('x', 'x')}`;
      node.dataset.col = definition.col;
      node.dataset.row = definition.row;
      node.dataset.footprint = definition.footprint;
      node.dataset.title = definition.title;
      node.dataset.desc = definition.title + ' world resource target.';
      node.dataset.action = definition.title === 'Gate 1' ? 'Inspect Gate' : 'Collect';
      node.dataset.reward = '0';
      node.innerHTML =
        '<div class="entity-shadow"></div>' +
        '<div class="entity-art-wrap"><img src="assets/' + definition.asset + '" alt="' + definition.title + '" /></div>' +
        '<div class="entity-label">' + definition.title + '</div>';
      worldMap.appendChild(node);
    });
  }

  ensureWorldNodes();

  const customEntityIds = new Set(['casino', 'squad', 'convoy', 'fuel-pit', 'steel-salvage', 'gate-1']);

  function openCustomModal(entity) {
    const modal = document.getElementById('modal');
    const title = document.getElementById('modal-title');
    const desc = document.getElementById('modal-desc');
    const action = document.getElementById('modal-action');
    if (!modal || !title || !desc || !action) return;

    refreshTimers();
    if (entity.id === 'casino') {
      title.textContent = 'Underground Casino';
      desc.textContent = bunkerSummary();
      action.textContent = state.worldSystems.bunkers.every((bunker) => bunker.status === 'captured') ? 'Bunkers Captured' : 'Capture Next Bunker';
    } else if (entity.id === 'squad') {
      const target = state.worldSystems.hitSquad.activeTarget;
      title.textContent = 'Hit Squad PvE';
      desc.textContent = `${target.name} · Cleared ${state.worldSystems.hitSquad.targetsCleared} times`;
      action.textContent = target.status === 'available' ? 'Attack Target' : `Target cooldown ${formatDuration(target.cooldownUntil - Date.now())}`;
    } else if (entity.id === 'convoy') {
      const convoy = state.worldSystems.convoy;
      title.textContent = 'Armored Convoy';
      desc.textContent = `Heists completed ${convoy.heistCount}`;
      action.textContent = convoy.status === 'available' ? 'Run Heist' : `Cooldown ${formatDuration(convoy.cooldownUntil - Date.now())}`;
    } else if (entity.id === 'fuel-pit') {
      const node = state.worldSystems.nodes.fuelPit;
      const cooldown = 10 * 60 * 1000 - (Date.now() - (node.lastCollectedAt || 0));
      title.textContent = 'Fuel Pit';
      desc.textContent = cooldown > 0 ? `Available in ${formatDuration(cooldown)}` : 'Fuel reserves ready';
      action.textContent = cooldown > 0 ? 'Collecting unavailable' : 'Collect Fuel';
    } else if (entity.id === 'steel-salvage') {
      const node = state.worldSystems.nodes.steelSalvage;
      const cooldown = 10 * 60 * 1000 - (Date.now() - (node.lastCollectedAt || 0));
      title.textContent = 'Steel Salvage';
      desc.textContent = cooldown > 0 ? `Available in ${formatDuration(cooldown)}` : 'Steel reserves ready';
      action.textContent = cooldown > 0 ? 'Collecting unavailable' : 'Collect Steel';
    } else if (entity.id === 'gate-1') {
      const gate = state.worldSystems.gate1;
      title.textContent = 'Gate 1';
      desc.textContent = gate.status === 'unlocked' ? 'Gate 1 unlocked' : `Locked · HQ level ${gate.requiredHQ} required`;
      action.textContent = gate.status === 'unlocked' ? 'Gate Unlocked' : 'Unlock Gate';
    }
    modal.classList.add('open');
  }

  document.addEventListener('click', (event) => {
    const entity = event.target.closest('.map-entity');
    if (!entity || !customEntityIds.has(entity.id)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openCustomModal(entity);
  }, true);

  document.getElementById('modal-action').addEventListener('click', (event) => {
    const title = document.getElementById('modal-title').textContent;
    const customTitles = new Set(['Underground Casino', 'Hit Squad PvE', 'Armored Convoy', 'Fuel Pit', 'Steel Salvage', 'Gate 1']);
    if (!customTitles.has(title)) return;
    event.preventDefault();
    event.stopImmediatePropagation();

    if (title === 'Underground Casino') {
      if (!captureNextBunker()) {
        refreshTimers();
      }
      openCustomModal(document.getElementById('casino'));
    } else if (title === 'Hit Squad PvE') {
      attackHitSquadTarget();
      openCustomModal(document.getElementById('squad'));
    } else if (title === 'Armored Convoy') {
      runConvoyHeist();
      openCustomModal(document.getElementById('convoy'));
    } else if (title === 'Fuel Pit') {
      collectNode('fuel');
      openCustomModal(document.getElementById('fuel-pit'));
    } else if (title === 'Steel Salvage') {
      collectNode('steel');
      openCustomModal(document.getElementById('steel-salvage'));
    } else if (title === 'Gate 1') {
      unlockGate1();
      openCustomModal(document.getElementById('gate-1'));
    }
  }, true);

  gs.WorldSystems = {
    state: state.worldSystems,
    refreshTimers,
    captureNextBunker,
    collectNode,
    attackHitSquadTarget,
    runConvoyHeist,
    unlockGate1
  };

  refreshTimers();
  save();
})();
