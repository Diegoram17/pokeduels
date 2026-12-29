# Arquitectura de PokeDuels

Los diagramas de este documento están escritos en [Mermaid](https://mermaid.js.org): GitHub los dibuja solo y se editan como texto, en el mismo archivo.

| Vista | Responde a |
|---|---|
| [Despliegue](#despliegue) | ¿Dónde corre cada parte? |
| [Capas](#capas) | ¿Cómo se organiza el código y quién depende de quién? |
| [Componentes y conectores](#componentes-y-conectores) | ¿Qué piezas hablan entre sí cuando el juego está en marcha? |
| [Un turno, paso a paso](#un-turno-paso-a-paso) | ¿Qué ocurre cuando un jugador ataca? |
| [Fases del duelo](#fases-del-duelo) | ¿Por qué estados pasa un combate? |
| [Modelo de datos](#modelo-de-datos) | ¿Qué se guarda en la base de datos? |

---

## Despliegue

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../docs/img/arquitectura-dark.png">
  <img src="../docs/img/arquitectura-light.png" alt="El navegador carga la interfaz desde Vercel y habla por REST y WebSocket con el backend en Render, que guarda los datos en PostgreSQL sobre Neon. GitHub despliega ambos lados." width="100%">
</picture>

- **Vercel** sirve la SPA (`frontend/dist/`) y se despliega con cada push a `master`.
- **Render** corre un único proceso, `node server.js`, con Express, Socket.IO y el motor de duelo dentro.
- **Neon** aloja PostgreSQL. El backend entra por un pool de `pg` (`DATABASE_URL`) y cada corrida de CI usa una rama efímera.
- Un **cron externo** llama a `GET /health` para que Render no duerma la instancia gratuita ([ADR-0006](../adrs/0006-resiliencia-cold-start.md)).

---

## Capas

Las dependencias van hacia abajo.

```mermaid
flowchart TB
  subgraph cliente["Navegador"]
    direction TB
    L1["<b>1 · Presentación</b><br/>routes/ · components/ · hoja de estilos"]
    L2["<b>2 · Estado de cliente</b><br/>MockStateProvider · store · hooks"]
    L3a["<b>3 · Transporte (cliente)</b><br/>lib/socket · lib/api"]
  end
  subgraph servidor["Servidor"]
    direction TB
    L3b["<b>3 · Transporte (servidor)</b><br/>app.js · ws/index.js · middleware/"]
    L4["<b>4 · Aplicación</b><br/>handlers de ws/ · routes/"]
    L5["<b>5 · Dominio</b><br/>engine/"]
    L6["<b>6 · Acceso a datos</b><br/>repositories/ · db/"]
  end
  L7[("<b>7 · Persistencia</b><br/>PostgreSQL · migrations/")]

  L1 -->|usa| L2
  L2 -->|emite eventos y peticiones| L3a
  L3a <-->|REST + WebSocket| L3b
  L3b -->|despacha| L4
  L4 -->|invoca reglas| L5
  L4 -->|lee y escribe| L6
  L5 -->|carga y guarda la ronda| L6
  L6 -->|pool.query| L7

  classDef ui fill:#2a63c4,stroke:#7fb2ff,color:#fff
  classDef srv fill:#b01217,stroke:#ff9c94,color:#fff
  classDef dom fill:#ffcb05,stroke:#8a6d00,color:#1a1400
  classDef db fill:#1f7340,stroke:#3ddc80,color:#fff
  class L1,L2,L3a ui
  class L3b,L4 srv
  class L5 dom
  class L6,L7 db
```

<details>
<summary><b>Qué archivos hay en cada capa</b></summary>

| Capa | Código |
|---|---|
| 1 · Presentación | `frontend/src/routes/*`, `components/*`, `assets/pokeduels-design-system.css` |
| 2 · Estado de cliente | `frontend/src/state/MockStateProvider.tsx`, `store.ts`, `schema.ts`, `hooks/useDuelSocket.ts`, `hooks/useMockPersistence.ts`, `hooks/useAttackReplay.ts` |
| 3 · Transporte | Cliente: `frontend/src/lib/socket.ts`, `lib/api.ts` · Servidor: `backend/app.js`, `ws/index.js`, `middleware/*` |
| 4 · Aplicación | `backend/ws/duelContext.js` (raíz de composición), `roomHandlers.js`, `teamHandlers.js`, `duelHandlers.js`, `turnCycle.js`, `tournamentLifecycle.js`, `duelLifecycle.js`, `duelBootstrap.js`, `botManager.js`, `roomState.js`, timers (`turnTimers.js`, `reconnectTimers.js`, `bracketWalkoverTimers.js`) · `routes/*` |
| 5 · Dominio | `backend/engine/roundResolver.js`, `stateMachine.js`, `switchValidation.js`, `damageCalc.js`, `typeEffectiveness.js`, `duelPhaseStore.js`, `faultIsolation.js`, `constants.js` |
| 6 · Acceso a datos | `backend/repositories/duelRepository.js` → `duelQueries.js`, `duelTransactions.js`, `duelStateMapper.js` · `backend/db/rooms.js`, `teamSelections.js`, `players.js`, `pokemons.js`, `reconciliation.js` |
| 7 · Persistencia | `backend/db/pool.js`, PostgreSQL en Neon, `backend/migrations/*` |

</details>

---

## Componentes y conectores

```mermaid
flowchart TB
  subgraph nav["Navegador"]
    SPA["Pantallas"] --> Store["Estado<br/>MockStateProvider"]
    Store --> SC["Cliente Socket.IO"]
    Store --> RC["Cliente REST"]
  end

  subgraph api["Backend"]
    WS["Servidor Socket.IO"]
    REST["API Express"]
    Room["RoomHandlers<br/>TeamHandlers"]
    Duel["DuelHandlers"]
    Turn["TurnCycle"]
    Bot["BotManager"]
    Tour["TournamentLifecycle"]
    WS --> Room
    WS --> Duel
    Duel --> Turn
    Duel --> Bot
    Turn --> Tour
  end

  subgraph motor["Motor de juego"]
    RR["RoundResolver"] --> SM["StateMachine"]
    RR --> TE["TypeEffectiveness<br/>matriz 18×18"]
  end

  subgraph datos["Datos"]
    Repo["Repositorios"] --> Pool["Pool pg"] --> DB[("PostgreSQL")]
  end

  SC <-->|"WebSocket"| WS
  RC -->|"HTTPS /api/*"| REST
  Turn --> RR
  RR --> Repo
  Turn --> Repo
  Room --> Repo
  REST --> Repo

  classDef ui fill:#2a63c4,stroke:#7fb2ff,color:#fff
  classDef srv fill:#b01217,stroke:#ff9c94,color:#fff
  classDef dom fill:#ffcb05,stroke:#8a6d00,color:#1a1400
  classDef db fill:#1f7340,stroke:#3ddc80,color:#fff
  class SPA,Store,SC,RC ui
  class WS,REST,Room,Duel,Turn,Bot,Tour srv
  class RR,SM,TE dom
  class Repo,Pool,DB db
```

**Eventos de WebSocket**

| Dirección | Eventos |
|---|---|
| Cliente → servidor | `room:join`, `room:ready`, `room:leave` · `team:select_starter`, `team:select_roster` · `duel:join`, `duel:select_lead`, `duel:select_action`, `duel:switch_decision`, `duel:surrender` |
| Servidor → cliente | `room:state`, `room:aborted`, `room:final_ranking` · `duel:start`, `duel:state`, `duel:turn_resolved`, `duel:awaiting_switch`, `duel:opponent_disconnected`, `duel:finished` · `tournament:bracket`, `tournament:awaiting_round` |

---

## Un turno, paso a paso

El cliente nunca calcula un resultado: envía una intención y dibuja lo que el servidor responde.

```mermaid
sequenceDiagram
  autonumber
  actor A as Jugador A
  actor B as Jugador B
  participant S as Servidor (ws/)
  participant M as Motor (engine/)
  participant D as PostgreSQL

  A->>S: duel:select_action
  Note over S: Arranca la espera de 10 s
  alt B responde a tiempo
    B->>S: duel:select_action
  else Se agota el tiempo
    S->>S: Ataque básico por B
  end
  S->>M: resolverRonda(acción A, acción B)
  M->>M: Orden, tipo, daño y KO
  M->>D: Guarda PS, PP y movimientos
  S-->>A: duel:turn_resolved
  S-->>B: duel:turn_resolved
  opt Un Pokémon cae y quedan más
    S-->>B: duel:awaiting_switch
    B->>S: duel:switch_decision
  end
  opt No queda ninguno
    S-->>A: duel:finished
    S-->>B: duel:finished
  end
```

---

## Fases del duelo

```mermaid
stateDiagram-v2
  direction LR
  [*] --> pending
  pending --> lead_selection: ambos listos
  lead_selection --> in_progress: líderes elegidos

  state in_progress {
    direction LR
    [*] --> acciones
    acciones --> resolviendo: ambos eligieron
    resolviendo --> acciones: siguiente ronda
    resolviendo --> cambio: un Pokémon cae
    cambio --> acciones: entra el relevo
  }

  in_progress --> finished: KO, rendición o desconexión
  pending --> aborted
  lead_selection --> aborted
  in_progress --> aborted
  finished --> [*]
  aborted --> [*]
```

Estas fases **no se guardan en la base de datos**: viven en la memoria del servidor (`phaseStore` y `roundState`, en `backend/ws/duelContext.js`). El cliente las deduce de cada mensaje con `deriveDuelPhase()` (`frontend/src/state/store.ts`).

---

## Modelo de datos

Diez tablas, definidas en `backend/migrations/` (`0001` a `0005`). No hay cuentas: un jugador es un apodo con un token de sesión.

```mermaid
erDiagram
  types ||--o{ pokemons : "tipifica"
  types ||--o{ type_effectiveness : "ataca / defiende"
  pokemons ||--o{ team_selections : "se elige en"
  pokemons ||--o{ duel_pokemon_state : "combate como"
  players ||--o{ room_players : "ocupa asiento"
  players ||--o{ team_selections : "arma equipo"
  players ||--o{ duels : "enfrenta"
  players ||--o{ duel_pokemon_state : "controla"
  players ||--o{ moves : "ejecuta"
  rooms ||--|{ room_players : "reúne"
  rooms ||--o{ team_selections : "contiene"
  rooms ||--o{ duels : "hospeda"
  duels ||--|{ duel_pokemon_state : "sigue el estado de"
  duels ||--o{ moves : "registra"
```

<details>
<summary><b>Columnas de cada tabla</b></summary>

PK: clave primaria · FK: clave foránea · UK: único.

| Tabla | Columnas |
|---|---|
| `players` | `id` (PK) · `nickname` · `session_token` (UK) · `is_bot` · `created_at` · `last_seen_at` |
| `types` | `name` (PK, 18 tipos) |
| `type_effectiveness` | `attacking_type` (PK FK) · `defending_type` (PK FK) · `multiplier` (0.5, 1 o 2) |
| `pokemons` | `id` (PK) · `name` (UK) · `type` (FK) · `pokeapi_id` · `sprite_url` · `back_sprite_url` · `is_starter` |
| `rooms` | `id` (PK) · `code` (UK) · `max_players` (2 o 4) · `status` (waiting, in_progress, finished, aborted) · `created_by` (FK) · `created_at` |
| `room_players` | `id` (PK) · `room_id` (FK) · `player_id` (FK) · `nickname` (único por sala) · `ready` · `connected` · `final_rank` (1 a 4) · `joined_at` |
| `team_selections` | `id` (PK) · `room_id` (FK) · `player_id` (FK) · `pokemon_id` (FK) · `is_starter` (exclusivo por sala) · `slot` (1 a 6) |
| `duels` | `id` (PK) · `room_id` (FK) · `player1_id` (FK) · `player2_id` (FK) · `round` (unica, semifinal, final, tercer_puesto) · `winner_id` (FK) · `status` (pending, in_progress, finished) · `end_reason` (ko, disconnect, surrender, walkover, server_restart) · `created_at` |
| `duel_pokemon_state` | `id` (PK) · `duel_id` (FK) · `player_id` (FK) · `pokemon_id` (FK) · `current_hp` (0 a 100) · `pp_move_1` (0 a 4) · `pp_move_2` (0 a 4) · `pp_move_3` (0 a 4) · `is_active` · `fainted` |
| `moves` | `id` (PK) · `duel_id` (FK) · `turn_number` · `player_id` (FK) · `action_type` (attack o switch) · `pokemon_id` (FK) · `move_index` (1 a 4) · `target_pokemon_id` (FK) · `damage_dealt` · `effectiveness` · `was_timeout` · `created_at` |

</details>

- Un duelo 1v1 crea una fila en `duels`; un torneo crea cuatro (dos semifinales, final y tercer puesto).
- El índice parcial `uq_starter_por_sala` impide que dos jugadores de una sala compartan inicial.
- `moves` solo crece: es el historial del combate.

---

> Decisiones y su porqué: [`TECH-DESIGN.md`](../TECH-DESIGN.md) · [`adrs/`](../adrs/) · [`DEPLOY-PLAN.md`](../DEPLOY-PLAN.md)
