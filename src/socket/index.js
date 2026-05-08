const { Server } = require('socket.io');
const registerLobbyHandlers = require('./handlers/lobbyHandlers');

const initSocket = (server) => {
  const io = new Server(server, {
    cors: {
      origin: '*', // Restrict to app domain in production
      methods: ['GET', 'POST'],
    },
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);
    registerLobbyHandlers(io, socket);
    // Phase 2: registerGameHandlers(io, socket) will be added here
  });

  return io;
};

module.exports = { initSocket };
