(function () {
  'use strict';

  const STORAGE_KEY = 'iron_syndicate_shared_game_state_v1';
  const STAMINA_MAX = 120;
  const STAMINA_REGEN_MS = 5 * 60 * 1000;
  const OFFLINE_PRODUCTION_LIMIT_MS = 8 * 60 * 60 * 1000;

  const troopBaseStats = {
    enforcer: {
      1: { atk: 18, def: 24, hp: 80 },
      2: { atk: 28, def: 37, hp: 124 },
      3: { atk: 43, def: 57, hp: 192 },
      4: { atk: 67, def: 88, hp: 298 },
      5: { atk: 104, def: 136, hp: 462 }
    },
    rider: {
      1: { atk: 22, def: 15, hp: 65 },
      2: { atk: 34, def: 23, hp: 101 },
      3: { atk: 53, def: 36, hp: 157 },
      4: { atk: 82, def: 56, hp: 243 },
      5: { atk: 127, def: 87, hp: 377 }
    },
    gunner: {
      1: { atk: 30, def: 10, hp: 55 },
      2: { atk: 47, def: 16, hp: 85 },
      3: { atk: 73, def: 25, hp: 132 },
      4: { atk: 113, def: 39, hp: 205 },
      5: { atk: 175, def: 60, hp: 318 }
    }
  };

  function troopState(baseStats) {
    return {
      activeTier: 1,
      countByTier: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      baseStats: JSON.parse(JSON.stringify(baseStats))
    };
  }

  function defaultState(now = Date.now()) {
    return {
      resources: { cash: 250000, fuel: 500, steel: 500, gems: 100, stamina: STAMINA_MAX },
      progression: { hqLevel: 1, vipLevel: 1, vipPoints: 0, power: 0 },
      production: {
        ratesPerHour: { cash: 5400, fuel: 288, steel: 432 },
        lastProductionAt: now
      },
      stamina: { lastRegenAt: now },
      troops: {
        enforcers: troopState(troopBaseStats.enforcer),
        riders: troopState(troopBaseStats.rider),
        gunners: troopState(troopBaseStats.gunner)
      },
      heroes: [
        { id: 'starter-varga', name: 'Varga Kade', level: 1, stars: 1, rarity: 'Legendary', specialty: 'Enforcer', unlocked: true, source: 'Free login', passiveBuffs: { def: 8, hp: 5 } },
        { id: 'starter-rook', name: 'Rook Cycler', level: 1, stars: 1, rarity: 'Epic', specialty: 'Rider', unlocked: false, source: 'Unlockable', passiveBuffs: { atk: 6, marchSpeed: 3 } },
        { id: 'starter-ix', name: 'IX-Null', level: 1, stars: 1, rarity: 'Epic', specialty: 'Gunner', unlocked: false, source: 'Unlockable', passiveBuffs: { atk: 8 } },
        { id: 'starter-mara', name: 'Mara Flint', level: 1, stars: 1, rarity: 'Epic', specialty: 'Enforcer', unlocked: false, source: 'Unlockable', passiveBuffs: { def: 6, hp: 4 } }
      ],
      activeRig: {
        level: 1,
        parts: 0,
        installedSkin: 'standard',
        ownedSkins: [
          { id: 'standard', name: 'Standard', accent: '#94a3b8', marchSpeedBonus: 0, atkBonus: 0 },
          { id: 'neon', name: 'Neon', accent: '#37e9ff', marchSpeedBonus: 2, atkBonus: 1 }
        ]
      },
      timers: {
        buildQueue: [],
        trainQueue: [],
        marchQueue: [],
        completed: { buildQueue: [], trainQueue: [], marchQueue: [] }
      },
      dailyLogin: { lastClaimDate: null }
    };
  }

  function deepMerge(base, saved) {
    if (!saved || typeof saved !== 'object') return base;
    if (Array.isArray(base)) return Array.isArray(saved) ? saved : base;
    const result = Array.isArray(base) ? [] : Object.assign({}, base);
    Object.keys(base).forEach((key) => {
      if (saved[key] === undefined) return;
      if (base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
        result[key] = deepMerge(base[key], saved[key]);
      } else {
        result[key] = saved[key];
      }
    });
    Object.keys(saved).forEach((key) => {
      if (result[key] === undefined) result[key] = saved[key];
    });
    return result;
  }

  function localDateKey(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function claimFreeDailyLogin() {
    const today = localDateKey(Date.now());
    if (state.dailyLogin.lastClaimDate === today) return false;
    state.dailyLogin.lastClaimDate = today;
    state.progression.vipPoints += 100;
    updateVipLevel();
    saveState();
    return true;
  }

  function updateVipLevel() {
    state.progression.vipLevel = Math.max(1, 1 + Math.floor(state.progression.vipPoints / 500));
  }

  function applyStaminaCatchUp(now = Date.now()) {
    const elapsed = Math.max(0, now - (state.stamina.lastRegenAt || now));
    const gained = Math.floor(elapsed / STAMINA_REGEN_MS);
    if (gained > 0) {
      state.resources.stamina = Math.min(STAMINA_MAX, (state.resources.stamina || 0) + gained);
      state.stamina.lastRegenAt += gained * STAMINA_REGEN_MS;
    }
  }

  function applyOfflineProduction(now = Date.now()) {
    const last = state.production.lastProductionAt || now;
    const elapsedMs = Math.min(OFFLINE_PRODUCTION_LIMIT_MS, Math.max(0, now - last));
    const elapsedHours = elapsedMs / (60 * 60 * 1000);
    if (elapsedHours > 0) {
      Object.keys(state.production.ratesPerHour).forEach((resource) => {
        if (typeof state.resources[resource] === 'number') {
          state.resources[resource] += state.production.ratesPerHour[resource] * elapsedHours;
        }
      });
    }
    state.production.lastProductionAt = now;
  }

  function processCompletedTimers(now = Date.now()) {
    ['buildQueue', 'trainQueue', 'marchQueue'].forEach((queueName) => {
      const queue = Array.isArray(state.timers[queueName]) ? state.timers[queueName] : [];
      const remaining = [];
      queue.forEach((timer) => {
        if (Number(timer.endsAt) <= now) {
          state.timers.completed[queueName].push(timer);
        } else {
          remaining.push(timer);
        }
      });
      state.timers[queueName] = remaining;
    });
  }

  function getTotalPower() {
    let power = (state.progression.hqLevel || 1) * 500 + (state.progression.vipLevel || 1) * 250;
    Object.keys(state.troops).forEach((troopName) => {
      const troop = state.troops[troopName];
      Object.keys(troop.countByTier).forEach((tier) => {
        const count = Number(troop.countByTier[tier] || 0);
        const stats = troop.baseStats[tier] || { atk: 0, def: 0, hp: 0 };
        power += count * (stats.atk + stats.def + stats.hp) * 0.35;
      });
    });
    state.heroes.forEach((hero) => {
      if (hero.unlocked) power += (hero.level || 1) * (hero.stars || 1) * 120;
    });
    power += (state.activeRig.level || 1) * 300 + (state.activeRig.parts || 0) * 10;
    state.progression.power = Math.round(power);
    return state.progression.power;
  }

  function saveState() {
    applyStaminaCatchUp();
    getTotalPower();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn('GameState save failed:', error);
    }
  }

  function loadState() {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch (error) {
      console.warn('GameState load failed:', error);
    }
    const merged = deepMerge(defaultState(), saved || {});
    return merged;
  }

  let state = loadState();
  if (!state.timers.completed) state.timers.completed = { buildQueue: [], trainQueue: [], marchQueue: [] };
  applyOfflineProduction();
  applyStaminaCatchUp();
  updateVipLevel();
  claimFreeDailyLogin();
  processCompletedTimers();
  getTotalPower();
  saveState();

  function addResource(resource, amount) {
    if (!(resource in state.resources) || !Number.isFinite(amount)) return false;
    state.resources[resource] = Math.max(0, state.resources[resource] + amount);
    saveState();
    return true;
  }

  function spendResource(resource, amount) {
    if (!(resource in state.resources) || !Number.isFinite(amount) || amount < 0) return false;
    if (state.resources[resource] < amount) return false;
    state.resources[resource] -= amount;
    saveState();
    return true;
  }

  const GameState = {
    state,
    STORAGE_KEY,
    STAMINA_MAX,
    addResource,
    spendResource,
    saveState,
    loadState,
    getTotalPower,
    claimFreeDailyLogin,
    processCompletedTimers,
    applyOfflineProduction,
    applyStaminaCatchUp
  };

  window.GameState = GameState;

  setInterval(saveState, 10000);
  document.addEventListener('click', saveState, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveState();
  });
})();
