(function () {
  'use strict';

  function ready() {
    if (!window.GameState) {
      console.error('devTools requires window.GameState');
      return;
    }

    const gs = window.GameState;
    const state = gs.state;
    const toggle = document.getElementById('dev-toggle');
    const panel = document.getElementById('dev-panel');
    const devTools = document.getElementById('dev-tools');

    if (devTools) devTools.remove();
    if (toggle) toggle.remove();
    if (panel) panel.remove();
    if (devTools || toggle || panel) return;
    if (!toggle || !panel) return;

    function toast(message) {
      const toast = document.getElementById('toast');
      if (!toast) return;
      toast.textContent = message;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 2200);
    }

    toggle.addEventListener('click', () => panel.classList.toggle('open'));

    document.querySelectorAll('[data-dev]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.dev;

        if (action === 'grant') {
          state.resources.cash += 100000;
          state.resources.fuel += 100000;
          state.resources.steel += 100000;
          state.resources.gems += 10000;
          gs.saveState();
          toast('+100k resources / 10k gems');
        } else if (action === 'timers') {
          ['buildQueue', 'trainQueue', 'marchQueue'].forEach((queueName) => {
            const queue = state.timers[queueName] || [];
            queue.forEach((timer) => {
              timer.endsAt = Date.now();
            });
          });
          if (state.baseSystems && state.baseSystems.hqUpgrade) state.baseSystems.hqUpgrade.endsAt = Date.now();
          state.worldSystems.bunkers.forEach((bunker) => {
            if (bunker.status === 'unlocking') bunker.unlockAt = Date.now();
          });
          gs.processCompletedTimers();
          gs.saveState();
          toast('Active timers completed');
        } else if (action === 'stamina') {
          state.resources.stamina = gs.STAMINA_MAX;
          state.stamina.lastRegenAt = Date.now();
          gs.saveState();
          toast('Stamina refilled');
        } else if (action === 'bunkers') {
          state.worldSystems.bunkers.forEach((bunker) => {
            bunker.status = bunker.status === 'captured' ? 'locked' : 'captured';
            bunker.unlockAt = null;
          });
          gs.saveState();
          toast('Casino bunker states toggled');
        } else if (action === 'reset') {
          try {
            localStorage.removeItem(gs.STORAGE_KEY);
          } catch (error) {
            console.warn('Save reset failed:', error);
          }
          location.reload();
        }

        if (typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('gamestate-changed'));
        }
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
