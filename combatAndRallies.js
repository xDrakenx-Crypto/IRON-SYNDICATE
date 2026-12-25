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
      const march = { id: `march-${Date.now()}-${Math.random().toString(16).slice(2)}`, targetId, rally: !!rally, startedAt: Date.now(), duration: profile.duration, endsAt, status: 'marching', profile };
      combatState.rallies.push(march);
      const worldDrawer = document.getElementById('world-drawer');
      if (worldDrawer) worldDrawer.classList.remove('open');
      gs.saveState();
      renderAlliance();
      updateActiveMarchUI();
      pushReport(`${rally ? 'Squad Rally' : 'Solo March'}: ${profile.name}`, `March launched.\nArrives in ${formatDuration(profile.duration)}.\nStamina cost: ${profile.stamina}.`);
      return true;
    }

    function resolveMarch(march) {
      const units = rallyUnits();
      const result = resolveCombat(units.attackers, units.defenders, { defenderBuff: march.profile.defender / 10000 });
      if (result.victim) result.victim = null;
      const heroXp = 25;
      (state.heroes || []).filter((hero) => hero.unlocked).forEach((hero) => {
        hero.xp = Number(hero.xp || 0) + heroXp;
      });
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
        loot: result.victory ? march.profile.loot : {},
        heroXp
      };
      combatState.reports.push({ title: `${report.outcome}: ${march.profile.name}`, report, createdAt: Date.now() });
      gs.saveState();
      showReport(`${report.outcome}: ${march.profile.name}`, report);
      showArrivalPopup(march, result.victory);
      const toast = document.getElementById('toast');
      if (toast) {
        toast.textContent = `${march.profile.name}: ${report.outcome} · Loot & XP awarded`;
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 2600);
      }
    }

    function showArrivalPopup(march, victory) {
      const entity = document.getElementById(march.targetId);
      if (!entity) return;
      const existing = entity.querySelector('.combat-arrival-popup');
      if (existing) existing.remove();
      const popup = document.createElement('div');
      popup.className = 'combat-arrival-popup';
      const cash = victory ? Number(march.profile.loot.cash || 0) : 0;
      popup.textContent = `+${cash ? '$' + cash.toLocaleString() : '$0'} · +25 XP`;
      entity.appendChild(popup);
      setTimeout(() => popup.remove(), 3000);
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
      updateActiveMarchUI();
    }

    function ensureMarchOverlay() {
      const worldMap = document.getElementById('world-map');
      if (!worldMap) return null;
      let canvas = document.getElementById('march-overlay');
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.id = 'march-overlay';
        canvas.width = 2560;
        canvas.height = 1440;
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.cssText = 'position:absolute;inset:0;width:2560px;height:1440px;z-index:120;pointer-events:none;';
        worldMap.appendChild(canvas);

        const marchStyle = document.createElement('style');
        marchStyle.textContent = `
          .combat-arrival-popup { position:absolute; left:50%; top:-78px; transform:translateX(-50%); z-index:140; padding:5px 9px; border-radius:999px; background:rgba(20,83,45,.96); border:1px solid #86efac; color:#dcfce7; font-size:.72rem; font-weight:900; white-space:nowrap; box-shadow:0 8px 18px rgba(0,0,0,.65); animation:combat-arrival-rise 3s ease forwards; pointer-events:none; }
          @keyframes combat-arrival-rise { 0% { opacity:0; transform:translate(-50%,10px) scale(.92); } 12%,75% { opacity:1; transform:translate(-50%,0) scale(1); } 100% { opacity:0; transform:translate(-50%,-18px) scale(.96); } }
        `;
        document.head.appendChild(marchStyle);
      }
      return canvas;
    }

    function animateMarchOverlay() {
      const canvas = ensureMarchOverlay();
      if (!canvas) return;
      const context = canvas.getContext('2d');
      const now = Date.now();
      context.clearRect(0, 0, canvas.width, canvas.height);
      const base = document.getElementById('base');
      const active = combatState.rallies.filter((march) => march.status === 'marching');

      active.forEach((march) => {
        const target = document.getElementById(march.targetId);
        if (!base || !target) return;
        const start = { x: base.offsetLeft, y: base.offsetTop - base.offsetHeight * 0.55 };
        const end = { x: target.offsetLeft, y: target.offsetTop - target.offsetHeight * 0.65 };
        const duration = Number(march.duration || march.profile.duration || 1);
        const elapsed = Math.max(0, Math.min(duration, now - Number(march.startedAt || now)));
        const progress = duration ? elapsed / duration : 1;
        const dashOffset = -(now / 35) % 24;

        context.save();
        context.beginPath();
        context.moveTo(start.x, start.y);
        context.lineTo(end.x, end.y);
        context.setLineDash([10, 14]);
        context.lineDashOffset = dashOffset;
        context.strokeStyle = 'rgba(250,204,21,.78)';
        context.lineWidth = 5;
        context.shadowColor = 'rgba(250,204,21,.45)';
        context.shadowBlur = 8;
        context.stroke();

        const marker = {
          x: start.x + (end.x - start.x) * progress,
          y: start.y + (end.y - start.y) * progress
        };
        context.setLineDash([]);
        context.beginPath();
        context.arc(marker.x, marker.y, 9, 0, Math.PI * 2);
        context.fillStyle = march.rally ? '#ef4444' : '#f59e0b';
        context.shadowColor = context.fillStyle;
        context.shadowBlur = 12;
        context.fill();
        context.lineWidth = 3;
        context.strokeStyle = '#fff7ed';
        context.stroke();
        context.restore();
      });
      requestAnimationFrame(animateMarchOverlay);
    }

    function formatCountdown(ms) {
      const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
      const minutes = Math.floor(totalSeconds / 60);
      const seconds = totalSeconds % 60;
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }

    function ensureActiveMarchUI() {
      let panel = document.getElementById('active-marches');
      if (!panel) {
        const style = document.createElement('style');
        style.textContent = `
          #active-marches { position: fixed; top: 64px; left: 16px; z-index: 220; width: 235px; display: none; gap: 6px; padding: 8px; border-radius: 10px; background: rgba(8,12,18,.96); border: 1px solid rgba(148,163,184,.28); box-shadow: 0 10px 28px rgba(0,0,0,.55); backdrop-filter: blur(8px); }
          #active-marches.open { display: grid; }
          #active-marches h4 { margin: 0; color: #f8fafc; font-size: .68rem; letter-spacing: .9px; text-transform: uppercase; }
          .active-march-row { display: grid; grid-template-columns: 1fr auto; gap: 5px 8px; align-items: center; padding: 6px; border-radius: 7px; background: rgba(30,41,59,.72); border: 1px solid rgba(148,163,184,.18); }
          .active-march-name { color:#f8fafc; font-size:.67rem; font-weight:800; }
          .active-march-time { color:#facc15; font:800 .72rem monospace; }
          .active-march-progress { grid-column:1 / 3; height:4px; overflow:hidden; border-radius:99px; background:rgba(15,23,42,.9); }
          .active-march-progress span { display:block; height:100%; width:100%; background:linear-gradient(90deg,#eab308,#ef4444); transition:width 1s linear; }
          .active-march-speed { grid-column:1 / 3; border:1px solid rgba(250,204,21,.45)!important; background:rgba(71,85,105,.78)!important; color:#fef9c3!important; padding:3px 6px!important; font-size:.58rem!important; }
          .combat-map-countdown { position:absolute; left:50%; top:-38px; transform:translateX(-50%); z-index:30; padding:2px 7px; border-radius:999px; background:rgba(8,11,16,.96); border:1px solid rgba(250,204,21,.72); color:#facc15; font:900 .68rem monospace; white-space:nowrap; box-shadow:0 4px 12px rgba(0,0,0,.65); pointer-events:none; }
          #convoy .combat-map-countdown { top:-54px; }
        `;
        document.head.appendChild(style);
        panel = document.createElement('aside');
        panel.id = 'active-marches';
        panel.setAttribute('aria-label', 'Active marches');
        document.body.appendChild(panel);
      }
      return panel;
    }

    function speedUpMarch(id) {
      const march = combatState.rallies.find((entry) => entry.id === id && entry.status === 'marching');
      if (!march) return;
      if (!gs.spendResource('cash', 5000)) {
        const toast = document.getElementById('toast');
        if (toast) {
          toast.textContent = 'Need $5,000 to speed up';
          toast.classList.add('show');
          setTimeout(() => toast.classList.remove('show'), 2200);
        }
        return;
      }
      march.endsAt = Date.now();
      gs.saveState();
      processRallies();
    }

    function updateActiveMarchUI() {
      const panel = ensureActiveMarchUI();
      const active = combatState.rallies.filter((march) => march.status === 'marching');
      panel.classList.toggle('open', active.length > 0);

      if (!active.length) panel.innerHTML = '';
      else {
        panel.innerHTML = '<h4>Active Marches</h4>' + active.map((march) => {
          const remaining = Math.max(0, march.endsAt - Date.now());
          const duration = Number(march.duration || march.profile.duration || 1);
          const progress = Math.max(0, Math.min(100, remaining / duration * 100));
          const type = march.rally ? 'Squad Rally' : 'Solo March';
          return `<div class="active-march-row" data-march-id="${march.id}">
            <span class="active-march-name">${march.profile.name}<br>${type}</span>
            <span class="active-march-time">${formatCountdown(remaining)}</span>
            <div class="active-march-progress"><span style="width:${progress}%"></span></div>
            <button type="button" class="action-btn active-march-speed" data-speed-march="${march.id}">Speed Up · $5,000</button>
          </div>`;
        }).join('');
        panel.querySelectorAll('[data-speed-march]').forEach((button) => {
          button.addEventListener('click', () => speedUpMarch(button.dataset.speedMarch));
        });
      }

      ['squad', 'convoy'].forEach((targetId) => {
        const entity = document.getElementById(targetId);
        if (!entity) return;
        let badge = entity.querySelector('.combat-map-countdown');
        const march = active.find((entry) => entry.targetId === targetId);
        if (!march) {
          if (badge) badge.remove();
          return;
        }
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'combat-map-countdown';
          entity.appendChild(badge);
        }
        badge.textContent = formatCountdown(Math.max(0, march.endsAt - Date.now()));
      });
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
      const closeButton = document.getElementById('world-drawer-close');
      drawer.insertBefore(controls, closeButton);

      const updateControls = () => {
        const title = (document.getElementById('world-drawer-title').textContent || '').toLowerCase();
        const soloButton = controls.querySelector('[data-march="solo"]');
        const rallyButton = controls.querySelector('[data-march="rally"]');
        const drawerAction = document.getElementById('world-drawer-action');
        const isHitSquad = title.includes('hit squad');
        const isConvoy = title.includes('armored convoy');

        soloButton.style.display = (isHitSquad || isConvoy) ? 'none' : '';
        rallyButton.style.display = isHitSquad ? 'none' : isConvoy ? '' : '';
        drawerAction.style.display = isConvoy ? 'none' : '';
        drawerAction.textContent = isHitSquad ? 'Attack' : 'Inspect';
      };

      document.getElementById('world-drawer-action').addEventListener('click', (event) => {
        const title = (document.getElementById('world-drawer-title').textContent || '').toLowerCase();
        if (!title.includes('hit squad')) return;
        event.stopImmediatePropagation();
        startMarch('squad', false);
      }, true);

      updateControls();
      new MutationObserver(updateControls).observe(
        document.getElementById('world-drawer-title'),
        { childList: true, characterData: true, subtree: true }
      );
      new MutationObserver(updateControls).observe(drawer, { attributes: true, attributeFilter: ['class'] });
    }

    gs.CombatAndRallies = { resolveCombat, startMarch, processRallies };
    ensureAllianceButton();
    ensureMarchControls();
    ensureActiveMarchUI();
    renderAlliance();
    updateActiveMarchUI();
    ensureMarchOverlay();
    requestAnimationFrame(animateMarchOverlay);
    setInterval(processRallies, 1000);
    setInterval(updateActiveMarchUI, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
