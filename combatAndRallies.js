(function () {
  'use strict';

  function ready() {
    if (!window.GameState) {
      console.error('combatAndRallies requires window.GameState');
      return;
    }

    const gs = window.GameState;
    const state = gs.state;
    state.combatAndRallies = state.combatAndRallies || {};
    const combatState = state.combatAndRallies;
    combatState.rallies = combatState.rallies || [];
    combatState.reports = combatState.reports || [];
    combatState.alliance = combatState.alliance || {
      name: 'Iron Syndicate',
      roster: [
        { name: 'Varga', role: 'Leader', power: 4200 },
        { name: 'Rook', role: 'Rider', power: 3100 },
        { name: 'Mara', role: 'Enforcer', power: 2800 }
      ],
      territoryBuffs: { cash: 0.05, atk: 0.03 }
    };

    const counters = { Enforcer: 'Gunner', Gunner: 'Rider', Rider: 'Enforcer' };

    function troopPower(type) {
      const troop = state.troops[type];
      if (!troop) return 0;
      let power = 0;
      Object.keys(troop.countByTier || {}).forEach((tier) => {
        const count = Number(troop.countByTier[tier] || 0);
        const stats = troop.baseStats[tier] || { atk: 0, def: 0, hp: 0 };
        power += count * (stats.atk + stats.def + stats.hp);
      });
      return power;
    }

    function resolveCombat(attackerUnits, defenderUnits, options = {}) {
      const unitTypes = {
        Enforcer: 'enforcers',
        Rider: 'riders',
        Gunner: 'gunners'
      };
      let attackerScore = 0;
      let defenderScore = 0;

      Object.keys(unitTypes).forEach((displayType) => {
        const attackerCount = Number(attackerUnits[displayType] || 0);
        const defenderCount = Number(defenderUnits[displayType] || 0);
        const troopName = unitTypes[displayType];
        const troop = state.troops[troopName];
        const tier = troop && troop.activeTier ? troop.activeTier : 1;
        const stats = (troop && troop.baseStats[tier]) || { atk: 20, def: 20, hp: 60 };
        const counterType = counters[displayType];
        const defenderBonus = defenderUnits[counterType] ? 1.15 : 1;
        attackerScore += attackerCount * (stats.atk + stats.def + stats.hp) * defenderBonus;
        defenderScore += defenderCount * (stats.atk + stats.def + stats.hp);
      });

      const heroBuff = (state.heroes || []).filter((hero) => hero.unlocked).reduce((sum, hero) => {
        const buff = hero.passiveBuffs || {};
        return sum + (buff.atk || 0) + (buff.def || 0) + (buff.hp || 0);
      }, 0) / 100;
      const rig = state.activeRig || {};
      const skin = (rig.ownedSkins || []).find((entry) => entry.id === rig.installedSkin) || {};
      const rigBuff = ((rig.level || 1) * 0.01) + ((skin.atkBonus || 0) * 0.01);
      const bunkerBuff = (state.worldSystems && state.worldSystems.bunkers || [])
        .filter((bunker) => bunker.status === 'captured')
        .reduce((sum, bunker) => sum + (bunker.buff.troopAtk || 0), 0);
      const territoryBuff = combatState.alliance.territoryBuffs.atk || 0;
      attackerScore *= 1 + heroBuff + rigBuff + bunkerBuff + territoryBuff;

      const variance = 0.9 + Math.random() * 0.2;
      attackerScore *= variance;
      defenderScore *= options.defenderBuff || 1;

      const margin = attackerScore - defenderScore;
      const victory = margin >= 0;
      const confidence = defenderScore > 0 ? attackerScore / (attackerScore + defenderScore) : 1;
      return {
        victory,
        attackerScore: Math.round(attackerScore),
        defenderScore: Math.round(defenderScore),
        margin: Math.round(margin),
        confidence: Number(confidence.toFixed(2))
      };
    }

    function formatDuration(ms) {
      const seconds = Math.max(0, Math.ceil(ms / 1000));
      const minutes = Math.floor(seconds / 60);
      return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
    }

    function showReport(title, result) {
      const drawer = document.getElementById('report-drawer');
      const reportTitle = document.getElementById('report-title');
      const reportContent = document.getElementById('report-content');
      if (!drawer || !reportTitle || !reportContent) return;
      reportTitle.textContent = title;
      reportContent.textContent = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
      drawer.classList.add('open');
    }

    function pushReport(title, report) {
      combatState.reports.push({ title, report, createdAt: Date.now() });
      gs.saveState();
      showReport(title, report);
    }

    function targetProfile(targetId) {
      if (targetId === 'convoy') return { name: 'Armored Convoy', stamina: 20, duration: 4 * 60 * 1000, defender: 9000, loot: { cash: 50000, parts: 3 } };
      if (targetId === 'casino') return { name: 'Underground Casino', stamina: 25, duration: 6 * 60 * 1000, defender: 12000, loot: { cash: 75000, gems: 20 } };
      return { name: 'Hit Squad', stamina: 10, duration: 3 * 60 * 1000, defender: 5500, loot: { cash: 12000, parts: 1 } };
    }

    function startMarch(targetId, rally) {
      const profile = targetProfile(targetId);
      if (!gs.spendResource('stamina', profile.stamina)) return false;
      const endsAt = Date.now() + profile.duration;
      const march = { id: `march-${Date.now()}-${Math.random().toString(16).slice(2)}`, targetId, rally: !!rally, endsAt, status: 'marching', profile };
      combatState.rallies.push(march);
      gs.saveState();
      renderAlliance();
      pushReport(`${rally ? 'Squad Rally' : 'Solo March'}: ${profile.name}`, `March launched.\nArrives in ${formatDuration(profile.duration)}.\nStamina cost: ${profile.stamina}.`);
      return true;
    }

    function resolveMarch(march) {
      const units = rallyUnits();
      const result = resolveCombat(units.attackers, units.defenders, { defenderBuff: march.profile.defender / 10000 });
      if (result.victim) result.victim = null;
      if (result.victory) {
        Object.keys(march.profile.loot).forEach((key) => {
          if (key === 'parts') state.activeRig.parts += march.profile.loot[key];
          else if (state.resources[key] !== undefined) gs.addResource(key, march.profile.loot[key]);
        });
      }
      march.status = 'resolved';
      const report = {
        target: march.profile.name,
        type: march.rally ? 'Squad Rally' : 'Solo March',
        outcome: result.victory ? 'Victory' : 'Defeat',
        attackerPower: result.attackerScore,
        defenderPower: result.defenderScore,
        confidence: result.confidence,
        loot: result.victory ? march.profile.loot : {}
      };
      combatState.reports.push({ title: `${report.outcome}: ${march.profile.name}`, report, createdAt: Date.now() });
      gs.saveState();
      showReport(`${report.outcome}: ${march.profile.name}`, report);
    }

    function rallyUnits() {
      return {
        attackers: {
          Enforcer: Number(state.troops.enforcers.countByTier[state.troops.enforcers.activeTier] || 0),
          Rider: Number(state.troops.riders.countByTier[state.troops.riders.activeTier] || 0),
          Gunner: Number(state.troops.gunners.countByTier[state.troops.gunners.activeTier] || 0)
        },
        defenders: { Gunner: 20, Rider: 15, Enforcer: 10 }
      };
    }

    function processRallies() {
      const now = Date.now();
      combatState.rallies.filter((march) => march.status === 'marching' && march.endsAt <= now).forEach(resolveMarch);
      combatState.rallies = combatState.rallies.filter((march) => march.status === 'marching');
      renderAlliance();
    }

    function renderAlliance() {
      const panel = document.getElementById('alliance-feed');
      if (!panel) return;
      const alliance = combatState.alliance;
      const roster = alliance.roster.map((member) => `${member.name} (${member.role}) · ${member.power}`).join('<br>');
      const active = combatState.rallies
        .filter((march) => march.status === 'marching')
        .map((march) => `${march.rally ? 'Rally' : 'March'} ${march.profile.name}: ${formatDuration(march.endsAt - Date.now())}`)
        .join('<br>') || 'No active rallies';
      panel.innerHTML =
        `<strong>${alliance.name}</strong><br>${roster}<br><br>` +
        `<strong>Territory buffs</strong><br>Cash +${alliance.territoryBuffs.cash * 100}% · ATK +${alliance.territoryBuffs.atk * 100}%<br><br>` +
        `<strong>Rally feed</strong><br>${active}`;
    }

    function ensureAllianceButton() {
      const bottom = document.getElementById('hud-bottom');
      if (!bottom || document.getElementById('alliance-toggle')) return;
      const button = document.createElement('button');
      button.id = 'alliance-toggle';
      button.className = 'action-btn';
      button.type = 'button';
      button.textContent = 'SYNDICATE';
      button.addEventListener('click', () => {
        renderAlliance();
        document.getElementById('alliance-panel').classList.toggle('open');
      });
      bottom.appendChild(button);
    }

    function ensureMarchControls() {
      const drawer = document.getElementById('world-drawer');
      if (!drawer || document.getElementById('combat-march-controls')) return;
      const controls = document.createElement('div');
      controls.id = 'combat-march-controls';
      controls.innerHTML =
        '<button class="action-btn" data-march="solo">Solo March</button>' +
        '<button class="action-btn" data-march="rally">Squad Rally</button>';
      controls.querySelectorAll('[data-march]').forEach((button) => {
        button.addEventListener('click', () => {
          const title = (document.getElementById('world-drawer-title').textContent || '').toLowerCase();
          let target = 'squad';
          if (title.includes('convoy')) target = 'convoy';
          if (title.includes('casino')) target = 'casino';
          startMarch(target, button.dataset.march === 'rally');
        });
      });
      drawer.appendChild(controls);
    }

    gs.CombatAndRallies = { resolveCombat, startMarch, processRallies };
    ensureAllianceButton();
    ensureMarchControls();
    renderAlliance();
    setInterval(processRallies, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
