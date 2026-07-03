const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const PORT = process.env.PORT || 3000;
const GOAL = 12;
const rooms = new Map();

app.use(express.static('public'));

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function roleForRound(round) {
  const block = Math.floor((round - 1) / 3);
  return block % 2 === 0 ? { emperor: 'p1', slave: 'p2' } : { emperor: 'p2', slave: 'p1' };
}

function makeHand(role, owner) {
  const special = role === 'emperor' ? 'emperor' : 'slave';
  const types = [special, 'citizen', 'citizen', 'citizen', 'citizen'];
  return types.map((type, index) => ({ id: `${owner}-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`, type }));
}

function compareCards(a, b) {
  if (a === b) return 'tie';
  if (a === 'emperor' && b === 'citizen') return 'a';
  if (a === 'citizen' && b === 'slave') return 'a';
  if (a === 'slave' && b === 'emperor') return 'a';
  return 'b';
}

function publicCard(card) {
  return card ? { id: card.id, type: card.type } : null;
}

function newGameState() {
  const state = {
    goal: GOAL,
    round: 1,
    duel: 1,
    phase: 'choose',
    roles: roleForRound(1),
    players: {
      p1: { name: 'Joueur 1', score: 0 },
      p2: { name: 'Joueur 2', score: 0 }
    },
    hands: { p1: [], p2: [] },
    selected: { p1: null, p2: null },
    revealed: { p1: null, p2: null },
    lastResult: null,
    history: []
  };
  resetRound(state);
  return state;
}

function resetRound(state) {
  state.roles = roleForRound(state.round);
  const p1Role = state.roles.emperor === 'p1' ? 'emperor' : 'slave';
  const p2Role = state.roles.emperor === 'p2' ? 'emperor' : 'slave';
  state.hands.p1 = makeHand(p1Role, 'p1');
  state.hands.p2 = makeHand(p2Role, 'p2');
  state.selected.p1 = null;
  state.selected.p2 = null;
  state.revealed.p1 = null;
  state.revealed.p2 = null;
  state.lastResult = null;
  state.duel = 1;
  state.phase = 'choose';
}

function nextRound(state) {
  state.round += 1;
  resetRound(state);
}

function endDuelIfReady(room) {
  const state = room.state;
  if (state.phase !== 'choose') return;
  if (!state.selected.p1 || !state.selected.p2) return;

  const p1Card = state.selected.p1;
  const p2Card = state.selected.p2;
  state.revealed.p1 = publicCard(p1Card);
  state.revealed.p2 = publicCard(p2Card);

  state.hands.p1 = state.hands.p1.filter(card => card.id !== p1Card.id);
  state.hands.p2 = state.hands.p2.filter(card => card.id !== p2Card.id);

  const result = compareCards(p1Card.type, p2Card.type);
  state.selected.p1 = null;
  state.selected.p2 = null;

  if (result === 'tie') {
    state.phase = 'revealTie';
    state.lastResult = {
      type: 'tie',
      text: `Duel ${state.duel} : Citoyen contre Citoyen, égalité.`,
      p1Card: p1Card.type,
      p2Card: p2Card.type
    };
    state.history.unshift(`M${state.round}.${state.duel} — Égalité : Citoyen / Citoyen`);
    state.duel += 1;
    emitRoom(room);
    setTimeout(() => {
      if (!rooms.has(room.code)) return;
      state.revealed.p1 = null;
      state.revealed.p2 = null;
      state.phase = 'choose';
      emitRoom(room);
    }, 1650);
    return;
  }

  const winner = result === 'a' ? 'p1' : 'p2';
  state.players[winner].score += 1;
  const winnerName = state.players[winner].name;
  state.phase = state.players[winner].score >= state.goal ? 'gameEnd' : 'roundEnd';
  state.lastResult = {
    type: 'win',
    winner,
    text: `${winnerName} gagne la manche ${state.round}.`,
    p1Card: p1Card.type,
    p2Card: p2Card.type
  };
  state.history.unshift(`M${state.round} — ${winnerName} gagne (${labelCard(p1Card.type)} vs ${labelCard(p2Card.type)})`);
  state.history = state.history.slice(0, 12);
  emitRoom(room);

  if (state.phase === 'roundEnd') {
    setTimeout(() => {
      if (!rooms.has(room.code)) return;
      nextRound(state);
      emitRoom(room);
    }, 2600);
  }
}

function labelCard(type) {
  return type === 'emperor' ? 'Roi' : type === 'slave' ? 'Esclave' : 'Citoyen';
}

function privateState(room, socketId) {
  const state = room.state;
  const key = room.players.p1 === socketId ? 'p1' : room.players.p2 === socketId ? 'p2' : 'spectator';
  const other = key === 'p1' ? 'p2' : 'p1';
  return {
    mode: 'online',
    roomCode: room.code,
    myKey: key,
    opponentKey: other,
    goal: state.goal,
    round: state.round,
    duel: state.duel,
    phase: state.phase,
    roles: state.roles,
    players: state.players,
    myHand: key === 'spectator' ? [] : state.hands[key].map(publicCard),
    opponentHandCount: key === 'spectator' ? 0 : state.hands[other].length,
    selected: key === 'spectator' ? { me: false, opponent: false } : {
      me: Boolean(state.selected[key]),
      opponent: Boolean(state.selected[other])
    },
    revealed: state.revealed,
    lastResult: state.lastResult,
    history: state.history
  };
}

function emitRoom(room) {
  for (const [key, socketId] of Object.entries(room.players)) {
    if (!socketId) continue;
    io.to(socketId).emit('state', privateState(room, socketId));
  }
}

function findRoomBySocket(socketId) {
  for (const room of rooms.values()) {
    if (room.players.p1 === socketId || room.players.p2 === socketId) return room;
  }
  return null;
}

io.on('connection', socket => {
  socket.on('createRoom', ({ name } = {}) => {
    const code = makeCode();
    const state = newGameState();
    state.players.p1.name = String(name || 'Joueur 1').slice(0, 18);
    const room = { code, players: { p1: socket.id, p2: null }, state };
    rooms.set(code, room);
    socket.join(code);
    socket.emit('roomCreated', { code });
    socket.emit('waiting', { code, message: 'Salon créé. En attente du Joueur 2.' });
    emitRoom(room);
  });

  socket.on('joinRoom', ({ code, name } = {}) => {
    const roomCode = String(code || '').trim().toUpperCase();
    const room = rooms.get(roomCode);
    if (!room) {
      socket.emit('roomError', { message: 'Salon introuvable.' });
      return;
    }
    if (room.players.p2 && room.players.p2 !== socket.id) {
      socket.emit('roomError', { message: 'Ce salon est déjà complet.' });
      return;
    }
    room.players.p2 = socket.id;
    room.state.players.p2.name = String(name || 'Joueur 2').slice(0, 18);
    socket.join(roomCode);
    io.to(roomCode).emit('roomReady', { code: roomCode });
    emitRoom(room);
  });

  socket.on('playCard', ({ cardId } = {}) => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    const key = room.players.p1 === socket.id ? 'p1' : room.players.p2 === socket.id ? 'p2' : null;
    if (!key || room.state.phase !== 'choose') return;
    if (room.state.selected[key]) return;
    const card = room.state.hands[key].find(c => c.id === cardId);
    if (!card) return;
    room.state.selected[key] = card;
    emitRoom(room);
    endDuelIfReady(room);
  });

  socket.on('restartGame', () => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    const p1Name = room.state.players.p1.name;
    const p2Name = room.state.players.p2.name;
    room.state = newGameState();
    room.state.players.p1.name = p1Name;
    room.state.players.p2.name = p2Name;
    emitRoom(room);
  });

  socket.on('disconnect', () => {
    const room = findRoomBySocket(socket.id);
    if (!room) return;
    io.to(room.code).emit('opponentLeft', { message: 'Ton adversaire a quitté le salon.' });
    rooms.delete(room.code);
  });
});

server.listen(PORT, () => {
  console.log(`E-Card Duel lancé sur http://localhost:${PORT}`);
});
