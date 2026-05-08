const { redis } = require('../config/redis');

const LOBBY_TTL = 60 * 60 * 2; // 2 hours

const lobbyKey = (code) => `lobby:${code}`;

/**
 * Retrieve a lobby from Redis.
 * Returns null if not found.
 */
const getLobby = async (code) => {
  const data = await redis.get(lobbyKey(code));
  return data ? JSON.parse(data) : null;
};

/**
 * Persist a lobby to Redis (resets TTL).
 */
const setLobby = async (code, lobby) => {
  await redis.setex(lobbyKey(code), LOBBY_TTL, JSON.stringify(lobby));
};

/**
 * Delete a lobby from Redis.
 */
const deleteLobby = async (code) => {
  await redis.del(lobbyKey(code));
};

/**
 * Check if a lobby code is already taken.
 */
const lobbyExists = async (code) => {
  const result = await redis.exists(lobbyKey(code));
  return result === 1;
};

module.exports = { getLobby, setLobby, deleteLobby, lobbyExists };
