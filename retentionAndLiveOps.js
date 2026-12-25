(function () {
  'use strict';

  function ready() {
    if (!window.GameState) {
      console.error('retentionAndLiveOps requires window.GameState');
      return;
    }

    const gs = window.GameState;
    const state = gs.state;
    state.liveOps = state.liveOps || {};
    state.liveOps.bounties = state.liveOps.bounties || { cycleAt: 0, contracts: [] };
    state.liveOps.lastSeenAt = state.liveOps.lastSeenAt || Date.now();
    state.liveOps.badges = state.liveOps.badges || { base: 2, shop: 3, bounties: 1 };

    const bountyTemplates = [
      { id: 'cash', name: 'Move 250k Cash', reward: { cash: 50000 }, target: 250000, progressKey: 'cashMoved' },
      { id: 'speed', name: 'Complete 2 timers', reward: { speedUps: 3 }, target: 2, progressKey: 'timersCompleted' },
      { id: 'gems', name: 'Win 1 rally', reward: { gems: 75 }, target: 1, progressKey: 'rallyWins' }
    ];

    function currentCycle() {
      return Math.floor(Date.now() / 86400000);
    }

    function ensureBounties() {
      if (state.liveOps.bounties.cycleAt !== currentCycle()) {
        state.liveOps.bounties = {
          cycleAt: currentCycle(),
          contracts: bountyTemplates.map((contract) => ({ ...contract, progress: 0, claimed: false }))
        };
      }
    }

    function claimContract(contract) {
      if (contract.claimed || contract.progress < contract.target) return;
      contract.claimed = true;
      if (contract.reward.cash) gs.addResource('cash', contract.reward.cash);
      if (contract.reward.gems) gs.addResource('gems', contract.reward.gems);
      if (contract.reward.speedUps) {
        state.resources.speedUps = (state.resources.speedUps || 0) + contract.reward.speedUps;
      }
      gs.saveState();
      renderBounties();
    }

    function renderBounties() {
      ensureBounties();
      const list = document.getElementById('bounty-list');
      if (!list) return;
      list.innerHTML = '';
      state.liveOps.bounties.contracts.forEach((contract) => {
        const row = document.createElement('div');
        row.className = 'liveops-row';
        const rewardText = Object.keys(contract.reward).map((key) => `${key}: ${contract.reward[key]}`).join(', ');
        row.textContent = `${contract.name} · ${Math.min(contract.progress, contract.target)}/${contract.target} · ${rewardText}`;
        if (contract.progress >= contract.target && !contract.claimed) {
          const button = document.createElement('button');
          button.className = 'action-btn';
          button.textContent = 'Claim';
          button.addEventListener('click', () => claimContract(contract));
          row.appendChild(button);
        }
        list.appendChild(row);
      });
    }

    function renderLeaderboard() {
      const content = document.getElementById('leaderboard-content');
      if (!content) return;
      content.innerHTML =
        '<div class="liveops-row"><strong>Might</strong><br>1. Vanta · 18,400<br>2. Kestrel · 16,900<br>3. You · ' + gs.getTotalPower() + '</div>' +
        '<div class="liveops-row"><strong>Heist Cash</strong><br>1. Morrow · $420,000<br>2. You · $315,000<br>3. Hex · $290,000</div>' +
        '<div class="liveops-row"><strong>Rally Wins</strong><br>1. Rook · 48<br>2. You · 31<br>3. Mara · 27</div>';
    }

    function ensureNavButtons() {
      const hudTop = document.getElementById('hud-top');
      const hudBottom = document.getElementById('hud-bottom');
      if (!hudTop || !hudBottom) return;

      const topButton = document.createElement('button');
      topButton.id = 'leaderboard-nav';
      topButton.className = 'action-btn';
      topButton.type = 'button';
      topButton.style.position = 'relative';
      topButton.textContent = 'LEADERBOARD';
      topButton.appendChild(createBadge('leaderboard-badge', state.liveOps.badges.shop || 0));
      topButton.addEventListener('click', () => {
        renderLeaderboard();
        document.getElementById('leaderboard-panel').classList.toggle('open');
      });
      hudTop.appendChild(topButton);

      const bountiesButton = document.createElement('button');
      bountiesButton.id = 'bounties-nav';
      bountiesButton.className = 'action-btn';
      bountiesButton.type = 'button';
      bountiesButton.style.position = 'relative';
      bountiesButton.textContent = 'BOUNTIES';
      bountiesButton.appendChild(createBadge('bounties-badge', state.liveOps.badges.bounties || 0));
      bountiesButton.addEventListener('click', () => {
        renderBounties();
        document.getElementById('liveops-panel').classList.toggle('open');
      });
      hudBottom.appendChild(bountiesButton);

      const baseButton = document.getElementById('base-view-toggle');
      if (baseButton) {
        baseButton.style.position = 'relative';
        baseButton.appendChild(createBadge('base-badge', state.liveOps.badges.base || 0));
      }
    }

    function createBadge(id, count) {
      const badge = document.createElement('span');
      badge.id = id;
      badge.className = `nav-badge${count > 0 ? ' visible' : ''}`;
      badge.textContent = count > 0 ? count : '';
      return badge;
    }

    function showOfflineSummary() {
      const now = Date.now();
      const awayMs = now - (state.liveOps.lastSeenAt || now);
      state.liveOps.lastSeenAt = now;
      if (awayMs < 5 * 60 * 1000) return;
      const hours = Math.min(8, awayMs / 3600000);
      const cash = Math.floor((state.production.ratesPerHour.cash || 0) * hours);
      const fuel = Math.floor((state.production.ratesPerHour.fuel || 0) * hours);
      const steel = Math.floor((state.production.ratesPerHour.steel || 0) * hours);
      document.getElementById('offline-summary').textContent =
        `${Math.floor(awayMs / 60000)} minutes away · +$${cash.toLocaleString()} cash · +${fuel} fuel · +${steel} steel`;
      document.getElementById('offline-modal').classList.add('open');
    }

    document.getElementById('offline-close').addEventListener('click', () => {
      document.getElementById('offline-modal').classList.remove('open');
      gs.saveState();
    });

    ensureNavButtons();
    ensureBounties();
    renderBounties();
    renderLeaderboard();
    showOfflineSummary();

    setInterval(() => {
      ensureBounties();
      renderBounties();
      gs.saveState();
    }, 60000);

    window.addEventListener('beforeunload', () => {
      state.liveOps.lastSeenAt = Date.now();
      gs.saveState();
    });

    window.RetentionAndLiveOps = {
      ensureBounties,
      renderBounties,
      renderLeaderboard,
      showOfflineSummary
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
