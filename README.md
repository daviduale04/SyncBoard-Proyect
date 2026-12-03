# SyncBoard · Lienzo Colaborativo en Tiempo Real

Aplicación web colaborativa en tiempo real desarrollada para la asignatura de **Programación Funcional** (Unidad 4 · Reto Integrador) en la Universidad Estatal Península de Santa Elena (UPSE). Permite que múltiples participantes ingresen a salas aisladas mediante código de acceso y colaboren simultáneamente sobre un lienzo híbrido (trazos libres en **HTML5 Canvas API** y notas adhesivas arrastrables) sin recargar la página.

## Integrantes
<<<<<<< HEAD
* **César David Guale Neira** (`daviduale04`) — Servidor HTTP/WebSocket en Node.js, pipeline reactivo con RxJS, despliegue y exposición mediante túnel HTTPS/WSS.
* **Joseph** (`josephperero15-ui`) — Núcleo funcional puro e inmutable, política de resolución de conflictos, interfaz web con Canvas API y pruebas automatizadas en Vitest.

## Video Demostrativo
* **Enlace al video (3–5 min):** `[PEGAR AQUÍ EL ENLACE DE YOUTUBE NO LISTADO O GOOGLE DRIVE]`
=======
* **David Guale** (`daviduale04`) — Servidor HTTP/WebSocket en Node.js, pipeline reactivo con RxJS, despliegue y exposición mediante túnel HTTPS/WSS.
* **Joseph Perero** (`josephperero15-ui`) — Núcleo funcional puro e inmutable, política de resolución de conflictos, interfaz web con Canvas API y pruebas automatizadas en Vitest.

## Video Demostrativo
* **Enlace al video (3–5 min):** `---`
>>>>>>> f69c931 (docs: agregar README completo con manual de uso, requisitos e integrantes)

---

## Arquitectura del Sistema (Functional Core, Imperative Shell)

El proyecto mantiene una separación estricta entre el dominio puro y los efectos secundarios de red, reloj e interfaz:

```text
Clientes Web (public/index.html, public/client.js)
       │  HTTPS / WSS (Túnel seguro)
       ▼
Imperative Shell (src/shell/server.js)
       │  Gestión de conexiones WebSocket, sesiones por sala y reloj
       ▼
Pipeline Reactivo · RxJS (src/shell/reactiveHub.js)
       ├── Rama 1 (COMMAND): filter -> scan -> share (ediciones sin pérdida)
       └── Rama 2 (CURSOR):  filter -> groupBy -> throttleTime(50ms)
       │
       ▼
Functional Core (src/core/boardCore.js)
<<<<<<< HEAD
       └── Funciones puras, estado inmutable (Object.freeze) y reglas de dominio
=======
       └── Funciones puras, estado inmutable (Object.freeze) y reglas de dominio
>>>>>>> f69c931 (docs: agregar README completo con manual de uso, requisitos e integrantes)
