// =============================================================================
// Lend & Borrow realtime client — one Socket.IO connection for the neighbour
// chat, sharing the app's JWT session.
//
// Design rules:
//   • the socket is OPTIONAL: every operation has a REST fallback, so a dead
//     or blocked websocket degrades to the previous polling behaviour instead
//     of breaking the conversation
//   • nothing here decides trust — the server validates the token, the
//     conversation membership, the message body and the rate limit; this
//     module only reports what the server said
//   • acks carry the persisted row. A resolved promise means PostgreSQL has
//     the message; a rejection means it does not, and the caller keeps the
//     draft so the user can retry
// =============================================================================
import { io } from 'socket.io-client';
import { getToken } from './api';

const ACK_TIMEOUT_MS = 5000;

let socket = null;
let socketToken = null;

// Same origin rules as the REST client in lib/api.js: VITE_API_URL when the
// API is deployed separately, otherwise the page's own origin (in dev the
// Vite proxy forwards /socket.io to :4000 with websockets enabled).
const apiOrigin = () => import.meta.env.VITE_API_URL || window.location.origin;

/**
 * Idempotent connect. Reuses the live socket, returns it even while it is
 * still (re)connecting so listeners can be attached, and only rebuilds the
 * socket when the session token itself changed (login as someone else).
 */
export function connectLendSocket() {
  const token = getToken();
  if (!token) return null;
  if (socket && socketToken === token) return socket;
  if (socket) {
    socket.close();
    socket = null;
  }
  socketToken = token;
  socket = io(apiOrigin(), {
    path: '/socket.io',
    auth: { token },
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
    timeout: ACK_TIMEOUT_MS,
    // The REST client never sends credentials either — the JWT is the only
    // thing that identifies this client.
    withCredentials: false,
  });
  return socket;
}

export function disconnectLendSocket() {
  if (socket) {
    socket.close();
    socket = null;
    socketToken = null;
  }
}

/** 'live' | 'connecting' | 'offline' — drives the UI's connection badge. */
export function lendSocketState() {
  if (!socket) return 'offline';
  return socket.connected ? 'live' : 'connecting';
}

const subscribe = (event, handler) => {
  if (!socket) return () => {};
  socket.on(event, handler);
  return () => {
    if (socket) socket.off(event, handler);
  };
};

export const onLendConnect = (handler) => subscribe('connect', handler);
export const onLendDisconnect = (handler) => subscribe('disconnect', handler);
export const onLendMessage = (handler) => subscribe('lend:message', handler);

/** Acknowledged request helper: resolves with the server's reply, or with
 *  { ok: false, error } on timeout — never throws for a slow server. */
function request(event, payload) {
  return new Promise((resolve) => {
    if (!socket?.connected) {
      resolve({ ok: false, error: 'not-connected' });
      return;
    }
    socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err, reply) => {
      if (err) resolve({ ok: false, error: 'Timed out waiting for the server.' });
      else resolve(reply || { ok: false, error: 'The server returned no reply.' });
    });
  });
}

/** Join the conversation room (server re-checks membership every time). */
export const joinLendConversation = (conversationId) =>
  request('lend:join', { conversationId });

export const leaveLendConversation = (conversationId) => {
  if (socket?.connected) socket.emit('lend:leave', { conversationId });
};

/**
 * Send through the socket. Resolves { ok: true, message } ONLY after the
 * server has written the row to PostgreSQL. When the socket is not connected
 * the caller should fall back to the REST endpoint instead of waiting.
 */
export const sendLendSocketMessage = (conversationId, body) =>
  request('lend:send', { conversationId, body });