import { Subject, EMPTY } from "rxjs";
import { filter, map, scan, groupBy, mergeMap, throttleTime, catchError, share } from "rxjs/operators";
import { createInitialRoomState, applyOperation } from "../core/boardCore.js";

export function createReactiveHub() {
  const incoming$ = new Subject();

  const metrics = {
    totalCommands: 0,
    cursorEventsProcessed: 0,
    rejectedConflicts: 0
  };

  const stateUpdates$ = incoming$.pipe(
    filter((msg) => msg.category === "COMMAND"),
    scan((roomsMap, msg) => {
      const currentRoom = roomsMap.get(msg.roomId) || createInitialRoomState(msg.roomId);
      const result = applyOperation(currentRoom, msg.action, msg.meta);

      const nextMap = new Map(roomsMap);
      nextMap.set(msg.roomId, result.state);

      nextMap.lastTransition = {
        roomId: msg.roomId,
        requestId: msg.requestId,
        senderSocket: msg.socket,
        result
      };
      return nextMap;
    }, new Map()),
    map((roomsMap) => roomsMap.lastTransition),
    catchError((err, caught) => {
      console.error("[RxJS Error en stateUpdates$]:", err);
      return caught;
    }),
    share()
  );

  const cursorUpdates$ = incoming$.pipe(
    filter((msg) => msg.category === "CURSOR"),
    groupBy((msg) => `${msg.roomId}:${msg.meta.userId}`),
    mergeMap((userCursor$) => userCursor$.pipe(throttleTime(50))),
    catchError(() => EMPTY),
    share()
  );

  const metricsSub1 = stateUpdates$.subscribe(({ result }) => {
    metrics.totalCommands++;
    if (!result.ok) metrics.rejectedConflicts++;
  });

  const metricsSub2 = cursorUpdates$.subscribe(() => {
    metrics.cursorEventsProcessed++;
  });

  return {
    dispatch: (event) => incoming$.next(event),
    stateUpdates$,
    cursorUpdates$,
    getMetrics: () => ({ ...metrics }),
    dispose: () => {
      metricsSub1.unsubscribe();
      metricsSub2.unsubscribe();
      incoming$.complete();
    }
  };
}
