const lobbyService = require('../../services/lobbyService');

// Generates a 6-character alphanumeric code (ambiguous chars removed)
const generateLobbyCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
};

/**
 * Builds a fresh lobby object.
 */
const buildLobby = (code, hostSocketId, settings = {}) => ({
  code,
  hostSocketId,
  status: 'waiting',   // 'waiting' | 'playing' | 'finished'
  settings: {
    maxPlayers:  settings.maxPlayers  ?? 10,
    roundCount:  settings.roundCount  ?? 5,
    answerTime:  settings.answerTime  ?? 60,    // seconds
    debateTime:  settings.debateTime  ?? 180,   // seconds
    voteTime:    settings.voteTime    ?? 15,    // seconds
    isPrivate:   settings.isPrivate   ?? false,
    password:    settings.password    ?? null,
    themes:      settings.themes      ?? [],    // [] = all themes
    rolesEnabled: settings.rolesEnabled ?? [],  // [] = no special roles (Phase 1)
  },
  players: [],
  game: null,
});

module.exports = (io, socket) => {

  // ─── CREATE LOBBY ──────────────────────────────────────────────────────────
  socket.on('create_lobby', async ({ settings = {} } = {}) => {
    try {
      // Generate a unique code
      let code;
      let attempts = 0;
      do {
        code = generateLobbyCode();
        attempts++;
      } while (await lobbyService.lobbyExists(code) && attempts < 10);

      const lobby = buildLobby(code, socket.id, settings);
      await lobbyService.setLobby(code, lobby);

      socket.join(code);
      socket.data.lobbyCode = code;

      socket.emit('lobby_created', { lobbyCode: code, lobby });
      console.log(`Lobby created: ${code} by socket ${socket.id}`);
    } catch (err) {
      console.error('create_lobby error:', err);
      socket.emit('error', { message: 'Failed to create lobby.' });
    }
  });

  // ─── JOIN LOBBY ────────────────────────────────────────────────────────────
  socket.on('join_lobby', async ({ lobbyCode, pseudo }) => {
    try {
      if (!lobbyCode || !pseudo) {
        return socket.emit('error', { message: 'lobbyCode and pseudo are required.' });
      }

      const lobby = await lobbyService.getLobby(lobbyCode);
      if (!lobby)                                  return socket.emit('error', { message: 'Lobby not found.' });
      if (lobby.status !== 'waiting')              return socket.emit('error', { message: 'Game already in progress.' });
      if (lobby.players.length >= lobby.settings.maxPlayers) return socket.emit('error', { message: 'Lobby is full.' });
      if (lobby.players.find(p => p.pseudo === pseudo))      return socket.emit('error', { message: 'Pseudo already taken.' });

      const player = {
        socketId:    socket.id,
        pseudo,
        score:       0,
        role:        'civil',  // default role — expandable in Phase 5
        isReady:     false,
        isConnected: true,
      };

      lobby.players.push(player);
      await lobbyService.setLobby(lobbyCode, lobby);

      socket.join(lobbyCode);
      socket.data.lobbyCode = lobbyCode;
      socket.data.pseudo    = pseudo;

      // Joining player gets the full lobby state
      socket.emit('join_success', { lobby });
      // Everyone else gets the updated player list
      socket.to(lobbyCode).emit('player_joined', { players: lobby.players, pseudo });

      console.log(`${pseudo} joined lobby ${lobbyCode}`);
    } catch (err) {
      console.error('join_lobby error:', err);
      socket.emit('error', { message: 'Failed to join lobby.' });
    }
  });

  // ─── START GAME ────────────────────────────────────────────────────────────
  socket.on('start_game', async () => {
    try {
      const lobbyCode = socket.data.lobbyCode;
      if (!lobbyCode) return socket.emit('error', { message: 'Not in a lobby.' });

      const lobby = await lobbyService.getLobby(lobbyCode);
      if (!lobby)                             return socket.emit('error', { message: 'Lobby not found.' });
      if (lobby.hostSocketId !== socket.id)   return socket.emit('error', { message: 'Only the host can start the game.' });
      if (lobby.players.length < 3)           return socket.emit('error', { message: 'At least 3 players are required.' });
      if (lobby.status !== 'waiting')         return socket.emit('error', { message: 'Game already started.' });

      lobby.status = 'playing';
      lobby.game = {
        currentRound:      0,
        totalRounds:       lobby.settings.roundCount,
        phase:             'starting',   // full phase enum defined in Phase 2
        currentQuestion:   null,
        answers:           {},           // { pseudo: answerText }
        drawnAnswer:       null,
        drawnPlayerPseudo: null,
        votes:             {},           // { voterPseudo: targetPseudo }
        readyPlayers:      [],           // used for skip/ready mechanics
        scores:            Object.fromEntries(lobby.players.map(p => [p.pseudo, 0])),
      };

      await lobbyService.setLobby(lobbyCode, lobby);

      io.to(lobbyCode).emit('game_started', {
        game:    lobby.game,
        players: lobby.players,
      });

      console.log(`Game started in lobby ${lobbyCode}`);
    } catch (err) {
      console.error('start_game error:', err);
      socket.emit('error', { message: 'Failed to start game.' });
    }
  });

  // ─── DISCONNECT ────────────────────────────────────────────────────────────
  socket.on('disconnect', async () => {
    try {
      const lobbyCode = socket.data.lobbyCode;
      if (!lobbyCode) return;

      const lobby = await lobbyService.getLobby(lobbyCode);
      if (!lobby) return;

      const playerIndex = lobby.players.findIndex(p => p.socketId === socket.id);
      if (playerIndex === -1) return;

      const pseudo = lobby.players[playerIndex].pseudo;

      if (lobby.status === 'waiting') {
        // Remove the player entirely while waiting
        lobby.players.splice(playerIndex, 1);

        if (lobby.players.length === 0) {
          await lobbyService.deleteLobby(lobbyCode);
          console.log(`Lobby ${lobbyCode} deleted (empty)`);
          return;
        }

        // Transfer host if necessary
        if (lobby.hostSocketId === socket.id) {
          lobby.hostSocketId = lobby.players[0].socketId;
          io.to(lobbyCode).emit('host_changed', { newHostPseudo: lobby.players[0].pseudo });
        }

        await lobbyService.setLobby(lobbyCode, lobby);
        io.to(lobbyCode).emit('player_left', { players: lobby.players, pseudo });
      } else {
        // During a game: keep the player slot, mark as disconnected
        // Reconnection logic will be added in Phase 3
        lobby.players[playerIndex].isConnected = false;
        await lobbyService.setLobby(lobbyCode, lobby);
        io.to(lobbyCode).emit('player_disconnected', { pseudo });
      }

      console.log(`Socket ${socket.id} (${pseudo}) disconnected from lobby ${lobbyCode}`);
    } catch (err) {
      console.error('disconnect handler error:', err);
    }
  });
};
