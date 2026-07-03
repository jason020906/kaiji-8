(() => {
  const GOAL = 12;
  const CARD_LABELS = { emperor: 'ROI', citizen: 'CITOYEN', slave: 'ESCLAVE' };
  const CARD_LABELS_SHORT = { emperor: 'Roi', citizen: 'Citoyen', slave: 'Esclave' };

  const $ = (id) => document.getElementById(id);
  const socket = io({ autoConnect: false });

  let mode = 'menu';
  let localState = null;
  let onlineState = null;
  let lastTimerKey = '';
  let timerEnd = Date.now() + 25000;
  let sfxEnabled = true;
  let renderLocked = false;

  const els = {
    menu: $('menu'), game: $('game'), onlineBox: $('onlineBox'), onlineStatus: $('onlineStatus'),
    nameP1: $('nameP1'), nameP2: $('nameP2'), aiDifficulty: $('aiDifficulty'),
    createRoomBtn: $('createRoomBtn'), joinRoomBtn: $('joinRoomBtn'), roomCodeInput: $('roomCodeInput'),
    p1NameTag: $('p1NameTag'), p2NameTag: $('p2NameTag'), scoreP1: $('scoreP1'), scoreP2: $('scoreP2'), roleP1: $('roleP1'), roleP2: $('roleP2'),
    panelP1: $('panelP1'), panelP2: $('panelP2'), roundTitle: $('roundTitle'), turnTitle: $('turnTitle'), timer: $('timer'),
    history: $('history'), opponentHand: $('opponentHand'), slotP1: $('slotP1'), slotP2: $('slotP2'), myHand: $('myHand'), handLabel: $('handLabel'),
    resultBanner: $('resultBanner'), roomInfo: $('roomInfo'), roomCodeLabel: $('roomCodeLabel'), copyRoomBtn: $('copyRoomBtn'),
    restartBtn: $('restartBtn'), quitBtn: $('quitBtn'), rulesBtn: $('rulesBtn'), musicBtn: $('musicBtn'), soundBtn: $('soundBtn'), chatBtn: $('chatBtn'),
    musicPanel: $('musicPanel'), closeMusic: $('closeMusic'), musicFile: $('musicFile'), audioPlayer: $('audioPlayer'), playMusic: $('playMusic'), pauseMusic: $('pauseMusic'), volumeRange: $('volumeRange'), loopMusic: $('loopMusic')
  };

  document.querySelectorAll('[data-start]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.start;
      if (target === 'online') {
        els.onlineBox.classList.toggle('hidden');
        els.onlineStatus.textContent = 'Crée un salon ou entre le code de ton pote.';
        return;
      }
      startLocalGame(target);
    });
  });

  els.createRoomBtn.addEventListener('click', () => {
    connectSocket();
    mode = 'online';
    socket.emit('createRoom', { name: cleanName(els.nameP1.value, 'Joueur 1') });
    els.onlineStatus.textContent = 'Création du salon...';
  });

  els.joinRoomBtn.addEventListener('click', () => {
    const code = els.roomCodeInput.value.trim().toUpperCase();
    if (!code) {
      els.onlineStatus.textContent = 'Entre le code du salon.';
      return;
    }
    connectSocket();
    mode = 'online';
    socket.emit('joinRoom', { code, name: cleanName(els.nameP1.value, 'Joueur 2') });
    els.onlineStatus.textContent = 'Connexion au salon...';
  });

  els.restartBtn.addEventListener('click', () => {
    if (mode === 'online') socket.emit('restartGame');
    else if (localState) startLocalGame(localState.kind);
  });

  els.quitBtn.addEventListener('click', () => {
    if (socket.connected) socket.disconnect();
    mode = 'menu';
    localState = null;
    onlineState = null;
    els.game.classList.add('hidden');
    els.menu.classList.remove('hidden');
    els.resultBanner.classList.add('hidden');
    els.onlineStatus.textContent = '';
  });

  els.rulesBtn.addEventListener('click', () => {
    flashBanner('ROI > CITOYEN · CITOYEN > ESCLAVE · ESCLAVE > ROI', 1900);
  });

  els.musicBtn.addEventListener('click', () => els.musicPanel.classList.toggle('hidden'));
  els.closeMusic.addEventListener('click', () => els.musicPanel.classList.add('hidden'));
  els.soundBtn.addEventListener('click', () => {
    sfxEnabled = !sfxEnabled;
    els.soundBtn.textContent = sfxEnabled ? '🔊' : '🔇';
  });
  els.chatBtn.addEventListener('click', () => flashBanner('Chat visuel prêt à brancher. Le salon en ligne fonctionne déjà.', 1900));

  els.musicFile.addEventListener('change', () => {
    const file = els.musicFile.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    els.audioPlayer.src = url;
    els.audioPlayer.volume = Number(els.volumeRange.value);
    els.audioPlayer.loop = els.loopMusic.checked;
    els.audioPlayer.play().catch(() => {});
  });
  els.playMusic.addEventListener('click', () => els.audioPlayer.play().catch(() => {}));
  els.pauseMusic.addEventListener('click', () => els.audioPlayer.pause());
  els.volumeRange.addEventListener('input', () => els.audioPlayer.volume = Number(els.volumeRange.value));
  els.loopMusic.addEventListener('change', () => els.audioPlayer.loop = els.loopMusic.checked);
  els.copyRoomBtn.addEventListener('click', async () => {
    const code = els.roomCodeLabel.textContent;
    try {
      await navigator.clipboard.writeText(code);
      flashBanner(`Code copié : ${code}`, 1000);
    } catch {
      flashBanner(`Code du salon : ${code}`, 1600);
    }
  });

  function connectSocket() {
    if (!socket.connected) socket.connect();
  }

  socket.on('roomCreated', ({ code }) => {
    els.onlineStatus.textContent = `Salon créé : ${code}. Donne ce code à ton pote.`;
  });
  socket.on('waiting', ({ code }) => {
    els.onlineStatus.textContent = `Salon ${code} créé. En attente du Joueur 2...`;
  });
  socket.on('roomReady', ({ code }) => {
    els.onlineStatus.textContent = `Salon ${code} prêt.`;
  });
  socket.on('roomError', ({ message }) => {
    els.onlineStatus.textContent = message || 'Erreur de salon.';
  });
  socket.on('opponentLeft', ({ message }) => {
    flashBanner(message || 'Adversaire déconnecté.', 3000);
  });
  socket.on('state', (state) => {
    mode = 'online';
    onlineState = state;
    showGame();
    render();
  });

  function cleanName(value, fallback) {
    const name = String(value || '').trim();
    return name ? name.slice(0, 18) : fallback;
  }

  function roleForRound(round) {
    const block = Math.floor((round - 1) / 3);
    return block % 2 === 0 ? { emperor: 'p1', slave: 'p2' } : { emperor: 'p2', slave: 'p1' };
  }

  function makeHand(role, owner) {
    const special = role === 'emperor' ? 'emperor' : 'slave';
    return [special, 'citizen', 'citizen', 'citizen', 'citizen'].map((type, i) => ({
      id: `${owner}-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
      type
    }));
  }

  function compareCards(a, b) {
    if (a === b) return 'tie';
    if (a === 'emperor' && b === 'citizen') return 'a';
    if (a === 'citizen' && b === 'slave') return 'a';
    if (a === 'slave' && b === 'emperor') return 'a';
    return 'b';
  }

  function startLocalGame(kind) {
    mode = kind;
    localState = {
      kind,
      goal: GOAL,
      round: 1,
      duel: 1,
      phase: 'choose',
      currentChooser: 'p1',
      players: {
        p1: { name: cleanName(els.nameP1.value, 'Joueur 1'), score: 0 },
        p2: { name: kind === 'ai' ? 'IA' : cleanName(els.nameP2.value, 'Joueur 2'), score: 0 }
      },
      roles: roleForRound(1),
      hands: { p1: [], p2: [] },
      selected: { p1: null, p2: null },
      revealed: { p1: null, p2: null },
      history: [],
      lastResult: null,
      aiDifficulty: els.aiDifficulty.value,
      aiMemory: { specialDuels: [] }
    };
    resetLocalRound();
    showGame();
    render();
  }

  function resetLocalRound() {
    const s = localState;
    s.roles = roleForRound(s.round);
    const p1Role = s.roles.emperor === 'p1' ? 'emperor' : 'slave';
    const p2Role = s.roles.emperor === 'p2' ? 'emperor' : 'slave';
    s.hands.p1 = makeHand(p1Role, 'p1');
    s.hands.p2 = makeHand(p2Role, 'p2');
    s.selected.p1 = null;
    s.selected.p2 = null;
    s.revealed.p1 = null;
    s.revealed.p2 = null;
    s.duel = 1;
    s.phase = 'choose';
    s.lastResult = null;
    s.currentChooser = 'p1';
  }

  function showGame() {
    els.menu.classList.add('hidden');
    els.game.classList.remove('hidden');
  }

  function playCard(cardId) {
    if (mode === 'online') {
      if (!onlineState || onlineState.phase !== 'choose' || onlineState.selected.me) return;
      socket.emit('playCard', { cardId });
      playSfx(320, 0.04);
      return;
    }
    if (!localState || localState.phase !== 'choose') return;
    const s = localState;
    const key = s.kind === 'local' ? s.currentChooser : 'p1';
    if (s.selected[key]) return;
    const card = s.hands[key].find(c => c.id === cardId);
    if (!card) return;
    s.selected[key] = card;
    if (key === 'p1' && card.type !== 'citizen') s.aiMemory.specialDuels.push(s.duel);
    playSfx(320, 0.04);

    if (s.kind === 'local') {
      if (key === 'p1') {
        s.currentChooser = 'p2';
        render();
        flashBanner(`${s.players.p2.name}, à toi de choisir.`, 900);
      } else {
        finishLocalDuelIfReady();
      }
      return;
    }

    render();
    setTimeout(() => {
      if (!localState || localState.phase !== 'choose') return;
      const aiCard = chooseAiCard(localState);
      localState.selected.p2 = aiCard;
      finishLocalDuelIfReady();
    }, 650 + Math.random() * 650);
  }

  function finishLocalDuelIfReady() {
    const s = localState;
    if (!s.selected.p1 || !s.selected.p2 || s.phase !== 'choose') return;
    const p1Card = s.selected.p1;
    const p2Card = s.selected.p2;
    s.revealed.p1 = { id: p1Card.id, type: p1Card.type };
    s.revealed.p2 = { id: p2Card.id, type: p2Card.type };
    s.hands.p1 = s.hands.p1.filter(c => c.id !== p1Card.id);
    s.hands.p2 = s.hands.p2.filter(c => c.id !== p2Card.id);
    s.selected.p1 = null;
    s.selected.p2 = null;

    const result = compareCards(p1Card.type, p2Card.type);
    playSfx(result === 'tie' ? 170 : 520, 0.08);

    if (result === 'tie') {
      s.phase = 'revealTie';
      s.lastResult = { type: 'tie', text: `Duel ${s.duel} : égalité.`, p1Card: p1Card.type, p2Card: p2Card.type };
      s.history.unshift(`M${s.round}.${s.duel} — Égalité : Citoyen / Citoyen`);
      s.duel += 1;
      render();
      setTimeout(() => {
        if (!localState) return;
        s.revealed.p1 = null;
        s.revealed.p2 = null;
        s.phase = 'choose';
        s.currentChooser = 'p1';
        render();
      }, 1650);
      return;
    }

    const winner = result === 'a' ? 'p1' : 'p2';
    s.players[winner].score += 1;
    s.phase = s.players[winner].score >= s.goal ? 'gameEnd' : 'roundEnd';
    s.lastResult = {
      type: 'win', winner,
      text: `${s.players[winner].name} gagne la manche ${s.round}.`,
      p1Card: p1Card.type, p2Card: p2Card.type
    };
    s.history.unshift(`M${s.round} — ${s.players[winner].name} gagne (${CARD_LABELS_SHORT[p1Card.type]} vs ${CARD_LABELS_SHORT[p2Card.type]})`);
    s.history = s.history.slice(0, 12);
    render();

    if (s.phase === 'roundEnd') {
      setTimeout(() => {
        if (!localState) return;
        s.round += 1;
        resetLocalRound();
        render();
      }, 2600);
    }
  }

  function chooseAiCard(s) {
    const hand = s.hands.p2;
    const diff = s.aiDifficulty;
    if (!hand.length) return null;
    if (diff === 'easy') return randomItem(hand);

    const humanHand = s.hands.p1;
    const probs = predictedHumanDistribution(s, humanHand, diff);
    const scored = hand.map(card => {
      let value = 0;
      for (const p of probs) {
        const r = compareCards(card.type, p.type);
        value += (r === 'a' ? 1 : r === 'b' ? -1 : 0) * p.prob;
      }
      return { card, value };
    }).sort((a, b) => b.value - a.value);

    const bestPool = scored.filter(x => x.value === scored[0].value).map(x => x.card);
    const best = randomItem(bestPool);
    const chance = diff === 'normal' ? 0.62 : diff === 'hard' ? 0.86 : 0.98;
    return Math.random() < chance ? best : randomItem(hand);
  }

  function predictedHumanDistribution(s, hand, diff) {
    const counts = {};
    for (const card of hand) counts[card.type] = (counts[card.type] || 0) + 1;
    const total = hand.length || 1;
    const base = Object.entries(counts).map(([type, count]) => ({ type, prob: count / total }));
    if (diff === 'normal') return base;

    const humanRole = s.roles.emperor === 'p1' ? 'emperor' : 'slave';
    const special = humanRole === 'emperor' ? 'emperor' : 'slave';
    if (!counts[special]) return base;

    let specialProbByDuel = [0, .12, .20, .34, .55, .92][Math.min(s.duel, 5)] || .25;
    if (diff === 'kaiji' && s.aiMemory.specialDuels.length) {
      const avg = s.aiMemory.specialDuels.reduce((a, b) => a + b, 0) / s.aiMemory.specialDuels.length;
      const closeToHabit = Math.max(0, 1 - Math.abs(s.duel - avg) / 3);
      specialProbByDuel = Math.min(.94, specialProbByDuel + closeToHabit * .22);
    }

    const citizenCount = counts.citizen || 0;
    if (!citizenCount) return [{ type: special, prob: 1 }];
    return [
      { type: special, prob: specialProbByDuel },
      { type: 'citizen', prob: 1 - specialProbByDuel }
    ];
  }

  function randomItem(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function getView() {
    if (mode === 'online' && onlineState) {
      const me = onlineState.myKey === 'p1' || onlineState.myKey === 'p2' ? onlineState.myKey : 'p1';
      const opponent = me === 'p1' ? 'p2' : 'p1';
      return {
        raw: onlineState,
        kind: 'online',
        me,
        opponent,
        players: onlineState.players,
        roles: onlineState.roles,
        round: onlineState.round,
        duel: onlineState.duel,
        goal: onlineState.goal,
        phase: onlineState.phase,
        myHand: onlineState.myHand || [],
        opponentHandCount: onlineState.opponentHandCount || 0,
        selectedMe: onlineState.selected?.me,
        selectedOpponent: onlineState.selected?.opponent,
        revealedMe: onlineState.revealed?.[me],
        revealedOpponent: onlineState.revealed?.[opponent],
        history: onlineState.history || [],
        lastResult: onlineState.lastResult,
        roomCode: onlineState.roomCode
      };
    }

    const s = localState;
    if (!s) return null;
    const me = s.kind === 'local' ? s.currentChooser : 'p1';
    const opponent = me === 'p1' ? 'p2' : 'p1';
    return {
      raw: s,
      kind: s.kind,
      me,
      opponent,
      players: s.players,
      roles: s.roles,
      round: s.round,
      duel: s.duel,
      goal: s.goal,
      phase: s.phase,
      myHand: s.hands[me],
      opponentHandCount: s.hands[opponent].length,
      selectedMe: Boolean(s.selected[me]),
      selectedOpponent: Boolean(s.selected[opponent]),
      revealedMe: s.revealed[me],
      revealedOpponent: s.revealed[opponent],
      history: s.history,
      lastResult: s.lastResult,
      roomCode: null
    };
  }

  function render() {
    if (renderLocked) return;
    renderLocked = true;
    requestAnimationFrame(() => {
      const v = getView();
      if (!v) { renderLocked = false; return; }

      updateTimerKey(v);
      renderPanels(v);
      renderHud(v);
      renderTable(v);
      renderHand(v);
      renderBanner(v);
      renderLocked = false;
    });
  }

  function renderPanels(v) {
    const top = v.opponent;
    const bottom = v.me;
    els.p1NameTag.textContent = v.players[top]?.name || (top === 'p1' ? 'JOUEUR 1' : 'JOUEUR 2');
    els.p2NameTag.textContent = v.players[bottom]?.name || (bottom === 'p1' ? 'JOUEUR 1' : 'JOUEUR 2');
    els.scoreP1.textContent = v.players[top]?.score ?? 0;
    els.scoreP2.textContent = v.players[bottom]?.score ?? 0;
    els.roleP1.textContent = roleNameFor(v, top);
    els.roleP2.textContent = roleNameFor(v, bottom);

    els.panelP1.querySelector('.avatar').className = `avatar avatar-${top}`;
    els.panelP2.querySelector('.avatar').className = `avatar avatar-${bottom}`;
    els.panelP1.querySelector('.player-tag').className = `player-tag ${top === 'p1' ? 'red' : 'blue'}`;
    els.panelP2.querySelector('.player-tag').className = `player-tag ${bottom === 'p1' ? 'red' : 'blue'}`;
  }

  function roleNameFor(v, key) {
    return v.roles.emperor === key ? 'ROI' : 'ESCLAVE';
  }

  function renderHud(v) {
    els.roundTitle.textContent = `MANCHE ${v.round} · SCORE / ${v.goal}`;
    if (v.phase === 'choose') {
      if (v.kind === 'online') {
        els.turnTitle.textContent = v.selectedMe ? 'EN ATTENTE DE L’ADVERSAIRE' : 'À TOI DE JOUER';
      } else if (v.kind === 'ai') {
        els.turnTitle.textContent = v.selectedMe ? 'L’IA RÉFLÉCHIT...' : `TOUR DE : ${v.players[v.me].name.toUpperCase()}`;
      } else {
        els.turnTitle.textContent = `TOUR DE : ${v.players[v.me].name.toUpperCase()}`;
      }
    } else if (v.phase === 'revealTie') {
      els.turnTitle.textContent = 'ÉGALITÉ — ON CONTINUE';
    } else if (v.phase === 'roundEnd') {
      els.turnTitle.textContent = 'MANCHE TERMINÉE';
    } else {
      els.turnTitle.textContent = 'PARTIE TERMINÉE';
    }

    els.history.innerHTML = v.history.length ? v.history.map(h => `<div>${escapeHtml(h)}</div>`).join('') : '<div>Aucune manche jouée.</div>';
    if (v.kind === 'online') {
      els.roomInfo.classList.remove('hidden');
      els.roomCodeLabel.textContent = v.roomCode || '-----';
    } else {
      els.roomInfo.classList.add('hidden');
    }
  }

  function renderTable(v) {
    els.opponentHand.innerHTML = '';
    const maxBacks = Math.min(v.opponentHandCount, 5);
    for (let i = 0; i < maxBacks; i++) {
      const card = createCard({ type: 'back', id: `opp-${i}` }, { back: true, small: true, disabled: true });
      card.style.setProperty('--rot', `${(i - 2) * 3}deg`);
      els.opponentHand.appendChild(card);
    }

    els.slotP1.innerHTML = '';
    els.slotP2.innerHTML = '';

    const opponentCard = v.revealedOpponent ? createCard(v.revealedOpponent, { table: true }) : v.selectedOpponent ? createCard({ type: 'back' }, { back: true, table: true }) : null;
    const myCard = v.revealedMe ? createCard(v.revealedMe, { table: true }) : v.selectedMe ? createCard({ type: 'back' }, { back: true, table: true }) : null;
    if (opponentCard) els.slotP1.appendChild(opponentCard);
    if (myCard) els.slotP2.appendChild(myCard);
  }

  function renderHand(v) {
    els.myHand.innerHTML = '';
    const canPlay = v.phase === 'choose' && !v.selectedMe && !(v.kind === 'online' && v.raw.myKey === 'spectator');
    els.handLabel.textContent = canPlay ? `${v.players[v.me].name}, choisis une carte` : handStatus(v);

    v.myHand.forEach((card, i) => {
      const el = createCard(card, { disabled: !canPlay });
      el.style.setProperty('--rot', `${(i - (v.myHand.length - 1) / 2) * 4}deg`);
      el.style.setProperty('--lift', `${Math.abs(i - 2) * 4}px`);
      if (canPlay) el.addEventListener('click', () => playCard(card.id));
      els.myHand.appendChild(el);
    });
  }

  function handStatus(v) {
    if (v.phase === 'choose' && v.selectedMe) return 'Carte posée face cachée. Attente...';
    if (v.phase === 'revealTie') return 'Égalité : les citoyens sont défaussés.';
    if (v.phase === 'roundEnd') return 'Nouvelle manche dans un instant...';
    if (v.phase === 'gameEnd') return 'Partie terminée.';
    return 'Patiente...';
  }

  function renderBanner(v) {
    if (v.phase === 'gameEnd') {
      const p1 = v.players.p1.score;
      const p2 = v.players.p2.score;
      const winner = p1 > p2 ? v.players.p1.name : v.players.p2.name;
      els.resultBanner.textContent = `${winner} REMPORTE LA PARTIE`;
      els.resultBanner.classList.remove('hidden');
      return;
    }
    if (v.phase === 'roundEnd' && v.lastResult) {
      els.resultBanner.textContent = v.lastResult.text;
      els.resultBanner.classList.remove('hidden');
      return;
    }
    if (v.phase === 'revealTie') {
      els.resultBanner.textContent = 'ÉGALITÉ';
      els.resultBanner.classList.remove('hidden');
      return;
    }
    els.resultBanner.classList.add('hidden');
  }

  function createCard(card, opts = {}) {
    const type = card.type === 'back' ? 'citizen' : card.type;
    const root = document.createElement('div');
    root.className = `card card-type-${type}`;
    if (opts.back) root.classList.add('flipped');
    if (opts.small) root.classList.add('back-mini');
    if (opts.table) root.classList.add('table-card');
    if (opts.disabled) root.classList.add('disabled');
    root.innerHTML = `
      <div class="card-inner">
        <div class="card-face card-front">
          <div class="card-title">${CARD_LABELS[type] || 'CARTE'}</div>
        </div>
        <div class="card-face card-back"></div>
      </div>`;
    return root;
  }

  function updateTimerKey(v) {
    const key = `${mode}-${v.round}-${v.duel}-${v.phase}-${v.me}-${v.selectedMe}`;
    if (key !== lastTimerKey) {
      lastTimerKey = key;
      timerEnd = Date.now() + 25000;
    }
  }

  setInterval(() => {
    const v = getView();
    if (!v || v.phase !== 'choose' || v.selectedMe) {
      els.timer.textContent = '00:--';
      return;
    }
    const left = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
    els.timer.textContent = `00:${String(left).padStart(2, '0')}`;
    if (left <= 0 && mode !== 'online') {
      const first = v.myHand[0];
      if (first) playCard(first.id);
    }
  }, 250);

  function flashBanner(text, ms = 1200) {
    els.resultBanner.textContent = text;
    els.resultBanner.classList.remove('hidden');
    clearTimeout(flashBanner._t);
    flashBanner._t = setTimeout(() => {
      const v = getView();
      if (!v || v.phase === 'choose') els.resultBanner.classList.add('hidden');
      else renderBanner(v);
    }, ms);
  }

  function playSfx(freq = 300, duration = 0.05) {
    if (!sfxEnabled) return;
    try {
      const ctx = playSfx.ctx || (playSfx.ctx = new (window.AudioContext || window.webkitAudioContext)());
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = 'triangle';
      gain.gain.value = 0.035;
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {}
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>'"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
  }
})();
