import { describe, it, expect } from "vitest";
import { createInitialRoomState, applyOperation } from "../src/core/boardCore.js";

describe("Núcleo Funcional SyncBoard (boardCore)", () => {
  const metaDavid = { userId: "u1", user: "David", timestamp: "2026-12-02T10:00:00Z" };
  const metaJoseph = { userId: "u2", user: "Joseph", timestamp: "2026-12-02T10:00:01Z" };

  it("crea una nota sin mutar el estado anterior", () => {
    const s0 = createInitialRoomState("UPSE01");
    const res = applyOperation(s0, {
      type: "ADD_NOTE",
      payload: { id: "n1", text: "Arquitectura FCIS", x: 100, y: 120 }
    }, metaDavid);

    expect(res.ok).toBe(true);
    expect(s0.version).toBe(0);
    expect(res.state.version).toBe(1);
    expect(res.state.elements["n1"].text).toBe("Arquitectura FCIS");
  });

  it("agrega trazos de Canvas de forma inmutable", () => {
    const s0 = createInitialRoomState("UPSE01");
    const res = applyOperation(s0, {
      type: "ADD_STROKE",
      payload: { id: "st1", points: [{ x: 10, y: 10 }, { x: 40, y: 50 }], color: "#38bdf8", width: 3 }
    }, metaJoseph);

    expect(res.ok).toBe(true);
    expect(s0.strokes.length).toBe(0);
    expect(res.state.strokes.length).toBe(1);
  });

  it("resuelve conflicto Last-Write-Wins incrementando la versión del elemento", () => {
    const s0 = createInitialRoomState("UPSE01");
    const s1 = applyOperation(s0, {
      type: "ADD_NOTE",
      payload: { id: "n1", text: "Borrador", x: 50, y: 50 }
    }, metaDavid).state;

    const s2 = applyOperation(s1, {
      type: "MOVE_OR_EDIT_NOTE",
      payload: { id: "n1", text: "Editado por Joseph", x: 220 }
    }, metaJoseph).state;

    expect(s2.elements["n1"].text).toBe("Editado por Joseph");
    expect(s2.elements["n1"].version).toBe(2);
    expect(s2.elements["n1"].updatedBy).toBe("Joseph");
  });

  it("rechaza edición si otro usuario ya eliminó la nota", () => {
    const s0 = createInitialRoomState("UPSE01");
    const s1 = applyOperation(s0, {
      type: "ADD_NOTE",
      payload: { id: "n1", text: "Temporal", x: 50, y: 50 }
    }, metaDavid).state;

    const s2 = applyOperation(s1, {
      type: "DELETE_NOTE",
      payload: { id: "n1" }
    }, metaDavid).state;

    const resConflicto = applyOperation(s2, {
      type: "MOVE_OR_EDIT_NOTE",
      payload: { id: "n1", x: 300 }
    }, metaJoseph);

    expect(resConflicto.ok).toBe(false);
    expect(resConflicto.error).toContain("Conflicto");
  });
});
