import express from "express";
import http from "http";
import crypto from "crypto";
import { WebSocketServer, WebSocket } from "ws";
import path from "path";
import { fileURLToPath } from "url";
import { createReactiveHub } from "./reactiveHub.js";
import { createInitialRoomState } from "../core/boardCore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static(path.join(__dirname, "../../public")));

const hub = createReactiveHub();
const latestRoomStates = new Map();
const roomClients = new Map();

const syncSub = hub.stateUpdates$.subscribe(({ roomId, requestId, senderSocket, result }) => {
  latestRoomStates.set(roomId, result.state);

  if (!result.ok) {
    if (senderSocket?.readyState === WebSocket.OPEN) {
      senderSocket.send(JSON.stringify({
        type: "ERROR_ACK",
        requestId,
        error: result.error,
        state: result.state
      }));
    }
    return;
  }

  if (senderSocket?.readyState === WebSocket.OPEN && requestId) {
    senderSocket.send(JSON.stringify({
      type: "ACK",
      requestId,
      version: result.state.version
    }));
  }

  const clients = roomClients.get(roomId);
  if (!clients) return;

  const payload = JSON.stringify({
    type: "STATE_UPDATED",
    state: result.state,
    audit: result.audit
  });

  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
});

const cursorSub = hub.cursorUpdates$.subscribe((msg) => {
  const clients = roomClients.get(msg.roomId);
  if (!clients) return;

  const payload = JSON.stringify({
    type: "REMOTE_CURSOR",
    userId: msg.meta.userId,
    user: msg.meta.user,
    color: msg.meta.color,
    x: msg.x,
    y: msg.y
  });

  for (const client of clients) {
    if (client !== msg.socket && client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
});

wss.on("connection", (ws) => {
  let session = null;

  ws.on("message", (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      ws.send(JSON.stringify({ type: "ERROR_ACK", error: "JSON inválido." }));
      return;
    }

    if (data.type === "JOIN_ROOM") {
      const roomId = String(data.roomId || "").trim().toUpperCase().slice(0, 20);
      const username = String(data.username || "").trim().slice(0, 25);

      if (!roomId || !username) {
        ws.send(JSON.stringify({ type: "ERROR_ACK", error: "Código de sala y usuario obligatorios." }));
        return;
      }

      session = {
        roomId,
        userId: data.userId || crypto.randomUUID(),
        username,
        color: data.color || "#2563eb"
      };

      if (!roomClients.has(roomId)) roomClients.set(roomId, new Set());
      roomClients.get(roomId).add(ws);

      const current = latestRoomStates.get(roomId) || createInitialRoomState(roomId);
      ws.send(JSON.stringify({ type: "SYNC_STATE", state: current, userId: session.userId }));

      hub.dispatch({
        category: "COMMAND",
        roomId,
        socket: ws,
        action: { type: "USER_JOIN" },
        meta: {
          userId: session.userId,
          user: session.username,
          color: session.color,
          timestamp: new Date().toISOString()
        }
      });
      return;
    }

    if (!session) {
      ws.send(JSON.stringify({ type: "ERROR_ACK", error: "Debes unirte a una sala primero." }));
      return;
    }

    if (data.type === "CURSOR_MOVE") {
      hub.dispatch({
        category: "CURSOR",
        roomId: session.roomId,
        socket: ws,
        x: data.x,
        y: data.y,
        meta: { userId: session.userId, user: session.username, color: session.color }
      });
      return;
    }

    if (data.type === "COMMAND") {
      hub.dispatch({
        category: "COMMAND",
        roomId: session.roomId,
        requestId: data.requestId,
        socket: ws,
        action: data.action,
        meta: {
          userId: session.userId,
          user: session.username,
          timestamp: new Date().toISOString()
        }
      });
    }
  });

  ws.on("close", () => {
    if (!session) return;
    const set = roomClients.get(session.roomId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) roomClients.delete(session.roomId);
    }

    hub.dispatch({
      category: "COMMAND",
      roomId: session.roomId,
      action: { type: "USER_LEAVE" },
      meta: {
        userId: session.userId,
        user: session.username,
        timestamp: new Date().toISOString()
      }
    });
  });
});

app.get("/api/metrics", (_req, res) => {
  res.json(hub.getMetrics());
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`SyncBoard activo en http://localhost:${PORT}`);
});

process.on("SIGINT", () => {
  syncSub.unsubscribe();
  cursorSub.unsubscribe();
  hub.dispose();
  process.exit(0);
});
