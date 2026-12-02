const boardEl = document.getElementById("board");
const canvas = document.getElementById("drawCanvas");
const ctx = canvas.getContext("2d");

const roomInput = document.getElementById("roomInput");
const userInput = document.getElementById("userInput");
const joinBtn = document.getElementById("joinBtn");
const addNoteBtn = document.getElementById("addNoteBtn");
const noteText = document.getElementById("noteText");
const noteColor = document.getElementById("noteColor");
const brushColor = document.getElementById("brushColor");
const clearCanvasBtn = document.getElementById("clearCanvasBtn");
const connStatus = document.getElementById("connStatus");
const usersList = document.getElementById("usersList");
const historyList = document.getElementById("historyList");
const roomVersion = document.getElementById("roomVersion");
const toastEl = document.getElementById("toast");

let ws = null;
let currentRoom = null;
let currentUser = null;
let latestState = null;
const userId = crypto.randomUUID();
const userColor = `hsl(${Math.floor(Math.random() * 360)}, 75%, 45%)`;

const pendingAcks = new Map();
const remoteCursors = new Map();

function resizeCanvas() {
  canvas.width = boardEl.clientWidth;
  canvas.height = boardEl.clientHeight;
  if (latestState) redrawStrokes(latestState.strokes);
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.style.display = "block";
  setTimeout(() => (toastEl.style.display = "none"), 3500);
}

// Espera asíncrona con límite de tiempo (2500 ms) usando Promise.race
function sendCommandWithTimeout(action, timeoutMs = 2500) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showToast("Sin conexión con el servidor.");
    return Promise.reject(new Error("WebSocket cerrado"));
  }

  const requestId = crypto.randomUUID();
  ws.send(JSON.stringify({ type: "COMMAND", requestId, action }));

  const ackPromise = new Promise((resolve, reject) => {
    pendingAcks.set(requestId, { resolve, reject });
  });

  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => {
      if (pendingAcks.has(requestId)) {
        pendingAcks.delete(requestId);
        reject(new Error("Timeout: el servidor no confirmó a tiempo."));
      }
    }, timeoutMs);
  });

  return Promise.race([ackPromise, timeoutPromise]);
}

function connectToRoom() {
  const room = roomInput.value.trim().toUpperCase();
  const user = userInput.value.trim();
  if (!room || !user) return showToast("Ingresa código de sala y usuario.");

  currentRoom = room;
  currentUser = user;
  remoteCursors.forEach((el) => el.remove());
  remoteCursors.clear();

  if (ws) ws.close();

  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${protocol}//${location.host}`);

  ws.onopen = () => {
    connStatus.textContent = `Conectado · ${currentRoom}`;
    connStatus.classList.add("online");
    ws.send(JSON.stringify({
      type: "JOIN_ROOM",
      roomId: currentRoom,
      userId,
      username: currentUser,
      color: userColor
    }));
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === "ACK") {
      const pending = pendingAcks.get(msg.requestId);
      if (pending) {
        pendingAcks.delete(msg.requestId);
        pending.resolve(msg);
      }
      return;
    }

    if (msg.type === "ERROR_ACK") {
      if (msg.requestId && pendingAcks.has(msg.requestId)) {
        const pending = pendingAcks.get(msg.requestId);
        pendingAcks.delete(msg.requestId);
        pending.reject(new Error(msg.error));
      }
      showToast(msg.error);
      if (msg.state) renderState(msg.state);
      return;
    }

    if (msg.type === "SYNC_STATE" || msg.type === "STATE_UPDATED") {
      renderState(msg.state);
    }

    if (msg.type === "REMOTE_CURSOR") {
      renderRemoteCursor(msg);
    }
  };

  ws.onclose = () => {
    connStatus.textContent = "Reconectando...";
    connStatus.classList.remove("online");
    if (currentRoom && currentUser) {
      setTimeout(() => {
        if (!ws || ws.readyState === WebSocket.CLOSED) connectToRoom();
      }, 2000);
    }
  };
}

function redrawStrokes(strokes = []) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const s of strokes) {
    if (!s.points || s.points.length < 2) continue;
    ctx.beginPath();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width || 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.stroke();
  }
}

function renderState(state) {
  latestState = state;
  roomVersion.textContent = `v${state.version}`;

  usersList.innerHTML = Object.values(state.users)
    .map((u) => `<li style="color:${u.color}; font-weight:bold;">● ${escapeHtml(u.username)}</li>`)
    .join("");

  historyList.innerHTML = [...state.history]
    .reverse()
    .map((h) => `<li><strong>[v${h.version}] ${escapeHtml(h.user)}:</strong> ${escapeHtml(h.summary)}</li>`)
    .join("");

  redrawStrokes(state.strokes);

  document.querySelectorAll(".note").forEach((n) => n.remove());

  Object.values(state.elements).forEach((el) => {
    const div = document.createElement("div");
    div.className = "note";
    div.style.background = el.color;
    div.style.left = `${el.x}px`;
    div.style.top = `${el.y}px`;

    div.innerHTML = `
      <div class="note-header">
        <span>${escapeHtml(el.updatedBy)}</span>
        <span>v${el.version}</span>
      </div>
      <div class="note-body">${escapeHtml(el.text)}</div>
      <div class="note-actions">
        <button data-edit="${el.id}">Editar</button>
        <button data-del="${el.id}">Borrar</button>
      </div>
    `;

    let dragging = false, offsetX = 0, offsetY = 0;
    div.addEventListener("mousedown", (e) => {
      if (e.target.tagName === "BUTTON") return;
      e.stopPropagation();
      dragging = true;
      offsetX = e.clientX - el.x;
      offsetY = e.clientY - el.y;
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      div.style.left = `${e.clientX - offsetX}px`;
      div.style.top = `${e.clientY - offsetY}px`;
    });

    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      sendCommandWithTimeout({
        type: "MOVE_OR_EDIT_NOTE",
        payload: { id: el.id, x: parseInt(div.style.left), y: parseInt(div.style.top) }
      }).catch((err) => showToast(err.message));
    });

    div.querySelector(`[data-edit="${el.id}"]`).onclick = () => {
      const nuevo = prompt("Nuevo texto:", el.text);
      if (nuevo !== null && nuevo.trim()) {
        sendCommandWithTimeout({
          type: "MOVE_OR_EDIT_NOTE",
          payload: { id: el.id, text: nuevo }
        }).catch((err) => showToast(err.message));
      }
    };

    div.querySelector(`[data-del="${el.id}"]`).onclick = () => {
      sendCommandWithTimeout({
        type: "DELETE_NOTE",
        payload: { id: el.id }
      }).catch((err) => showToast(err.message));
    };

    boardEl.appendChild(div);
  });
}

function renderRemoteCursor({ userId: uid, user, color, x, y }) {
  let cursorEl = remoteCursors.get(uid);
  if (!cursorEl) {
    cursorEl = document.createElement("div");
    cursorEl.className = "cursor";
    cursorEl.innerHTML = `<div class="cursor-tag" style="background:${color}">↖ ${escapeHtml(user)}</div>`;
    boardEl.appendChild(cursorEl);
    remoteCursors.set(uid, cursorEl);
  }
  cursorEl.style.transform = `translate(${x}px, ${y}px)`;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

let isDrawing = false;
let currentPoints = [];

canvas.addEventListener("mousedown", (e) => {
  if (!currentRoom) return;
  isDrawing = true;
  const rect = canvas.getBoundingClientRect();
  currentPoints = [{ x: Math.round(e.clientX - rect.left), y: Math.round(e.clientY - rect.top) }];
});

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = Math.round(e.clientX - rect.left);
  const y = Math.round(e.clientY - rect.top);

  if (ws && ws.readyState === WebSocket.OPEN && currentRoom) {
    ws.send(JSON.stringify({ type: "CURSOR_MOVE", x, y }));
  }

  if (!isDrawing) return;
  const prev = currentPoints[currentPoints.length - 1];
  currentPoints.push({ x, y });

  ctx.beginPath();
  ctx.strokeStyle = brushColor.value;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.moveTo(prev.x, prev.y);
  ctx.lineTo(x, y);
  ctx.stroke();
});

window.addEventListener("mouseup", () => {
  if (!isDrawing) return;
  isDrawing = false;
  if (currentPoints.length >= 2) {
    sendCommandWithTimeout({
      type: "ADD_STROKE",
      payload: {
        id: crypto.randomUUID(),
        points: currentPoints,
        color: brushColor.value,
        width: 3
      }
    }).catch((err) => showToast(err.message));
  }
  currentPoints = [];
});

joinBtn.onclick = connectToRoom;

addNoteBtn.onclick = () => {
  const text = noteText.value.trim();
  if (!text) return showToast("Escribe el texto de la nota.");
  sendCommandWithTimeout({
    type: "ADD_NOTE",
    payload: {
      id: crypto.randomUUID(),
      text,
      x: 80 + Math.floor(Math.random() * 240),
      y: 80 + Math.floor(Math.random() * 180),
      color: noteColor.value
    }
  })
    .then(() => (noteText.value = ""))
    .catch((err) => showToast(err.message));
};

clearCanvasBtn.onclick = () => {
  sendCommandWithTimeout({ type: "CLEAR_STROKES" }).catch((err) => showToast(err.message));
};
