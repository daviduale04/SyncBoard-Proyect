export const createInitialRoomState = (roomId) => Object.freeze({
  roomId,
  version: 0,
  elements: Object.freeze({}), // Notas colaborativas
  strokes: Object.freeze([]),  // Trazos libres del Canvas API
  history: Object.freeze([]),  // Auditoría de acciones
  users: Object.freeze({})     // Participantes conectados
});

const withValidation = (validator) => (reducer) => (state, action, meta) => {
  const error = validator(state, action, meta);
  if (error) {
    return Object.freeze({ ok: false, error, state });
  }
  return reducer(state, action, meta);
};

const validateCommand = (_state, action, meta) => {
  if (!meta?.user || !meta?.timestamp) return "Metadatos de usuario o tiempo faltantes.";
  if (!action?.type) return "Tipo de acción no especificado.";
  return null;
};

const createAuditEntry = (version, meta, type, summary) => Object.freeze({
  version,
  user: meta.user,
  type,
  summary,
  timestamp: meta.timestamp
});

const rawApplyOperation = (state, action, meta) => {
  const nextVersion = state.version + 1;

  switch (action.type) {
    case "USER_JOIN": {
      const nextUsers = Object.freeze({
        ...state.users,
        [meta.userId]: Object.freeze({
          userId: meta.userId,
          username: meta.user,
          color: meta.color || "#3b82f6"
        })
      });
      return Object.freeze({
        ok: true,
        state: Object.freeze({ ...state, version: nextVersion, users: nextUsers }),
        audit: createAuditEntry(nextVersion, meta, "JOIN", `Se unió ${meta.user}`)
      });
    }

    case "USER_LEAVE": {
      const { [meta.userId]: removed, ...remainingUsers } = state.users;
      if (!removed) return Object.freeze({ ok: true, state });
      return Object.freeze({
        ok: true,
        state: Object.freeze({
          ...state,
          version: nextVersion,
          users: Object.freeze(remainingUsers)
        }),
        audit: createAuditEntry(nextVersion, meta, "LEAVE", `Salió ${meta.user}`)
      });
    }

    case "ADD_STROKE": {
      const { id, points, color, width } = action.payload;
      if (!id || !Array.isArray(points) || points.length < 2) {
        return Object.freeze({ ok: false, error: "Trazo inválido en el lienzo.", state });
      }
      const newStroke = Object.freeze({
        id,
        points: Object.freeze(points.map((p) => Object.freeze({ x: Number(p.x), y: Number(p.y) }))),
        color: color || "#38bdf8",
        width: Number(width) || 3,
        author: meta.user
      });
      const audit = createAuditEntry(nextVersion, meta, "STROKE", `Dibujó un trazo libre`);
      return Object.freeze({
        ok: true,
        state: Object.freeze({
          ...state,
          version: nextVersion,
          strokes: Object.freeze([...state.strokes.slice(-199), newStroke]),
          history: Object.freeze([...state.history.slice(-29), audit])
        }),
        audit
      });
    }

    case "CLEAR_STROKES": {
      const audit = createAuditEntry(nextVersion, meta, "CLEAR_CANVAS", `Limpió los trazos del lienzo`);
      return Object.freeze({
        ok: true,
        state: Object.freeze({
          ...state,
          version: nextVersion,
          strokes: Object.freeze([]),
          history: Object.freeze([...state.history.slice(-29), audit])
        }),
        audit
      });
    }

    case "ADD_NOTE": {
      const { id, text, x, y, color } = action.payload;
      if (!id || !text?.trim()) {
        return Object.freeze({ ok: false, error: "La nota requiere ID y texto.", state });
      }
      if (state.elements[id]) {
        return Object.freeze({ ok: false, error: "El ID del elemento ya existe.", state });
      }

      const newElement = Object.freeze({
        id,
        text: text.trim().slice(0, 140),
        x: Number(x) || 60,
        y: Number(y) || 60,
        color: color || "#fef08a",
        version: 1,
        updatedBy: meta.user,
        updatedAt: meta.timestamp
      });

      const audit = createAuditEntry(nextVersion, meta, "ADD_NOTE", `Creó nota "${newElement.text}"`);
      return Object.freeze({
        ok: true,
        state: Object.freeze({
          ...state,
          version: nextVersion,
          elements: Object.freeze({ ...state.elements, [id]: newElement }),
          history: Object.freeze([...state.history.slice(-29), audit])
        }),
        audit
      });
    }

    case "MOVE_OR_EDIT_NOTE": {
      const { id, x, y, text } = action.payload;
      const existing = state.elements[id];
      if (!existing) {
        return Object.freeze({
          ok: false,
          error: `Conflicto: el elemento ${id.slice(0, 6)} ya fue eliminado por otro usuario.`,
          state
        });
      }

      const updatedElement = Object.freeze({
        ...existing,
        x: x !== undefined ? Number(x) : existing.x,
        y: y !== undefined ? Number(y) : existing.y,
        text: text !== undefined ? String(text).trim().slice(0, 140) : existing.text,
        version: existing.version + 1,
        updatedBy: meta.user,
        updatedAt: meta.timestamp
      });

      const audit = createAuditEntry(
        nextVersion,
        meta,
        "UPDATE_NOTE",
        `Editó nota #${id.slice(0, 4)} (v${updatedElement.version})`
      );

      return Object.freeze({
        ok: true,
        state: Object.freeze({
          ...state,
          version: nextVersion,
          elements: Object.freeze({ ...state.elements, [id]: updatedElement }),
          history: Object.freeze([...state.history.slice(-29), audit])
        }),
        audit
      });
    }

    case "DELETE_NOTE": {
      const { id } = action.payload;
      if (!state.elements[id]) {
        return Object.freeze({
          ok: false,
          error: `Conflicto: el elemento ${id.slice(0, 6)} ya no existe.`,
          state
        });
      }
      const { [id]: deleted, ...restElements } = state.elements;
      const audit = createAuditEntry(nextVersion, meta, "DELETE_NOTE", `Eliminó nota "${deleted.text}"`);

      return Object.freeze({
        ok: true,
        state: Object.freeze({
          ...state,
          version: nextVersion,
          elements: Object.freeze(restElements),
          history: Object.freeze([...state.history.slice(-29), audit])
        }),
        audit
      });
    }

    default:
      return Object.freeze({ ok: false, error: `Operación desconocida: ${action.type}`, state });
  }
};

export const applyOperation = withValidation(validateCommand)(rawApplyOperation);
