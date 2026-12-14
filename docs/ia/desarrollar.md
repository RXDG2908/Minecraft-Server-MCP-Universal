# Desarrollar el repo

## Preparar

```bash
npm install
npm run build        # tsc -p tsconfig.build.json → dist/
npm test             # ava + tsx; todos deben pasar
npm run lint         # eslint sobre src/ y tests/
npm run dev          # corre src/main.ts sin compilar (tsx)
```

Para probar herramientas sin cliente MCP, compila y usa `node scripts/mcp-call.mjs <herramienta> '<json>'` (con varios pares se ejecutan en orden). Las opciones extra van en la variable `MCP_ARGS`, por ejemplo `MCP_ARGS="--server-dir D:/otro-server"`.

## Arquitectura

```
cliente MCP ──stdio──► src/main.ts
                          ├─ ToolFactory (src/tool-factory.ts)
                          │    ├─ registerTool(...)       herramientas del bot (requieren conexión)
                          │    └─ registerAdminTool(...)  herramientas del server (no requieren bot)
                          ├─ herramientas del bot: position, inventory, block, entity, chat,
                          │                        flight, gamestate, crafting, furnace
                          └─ herramientas del server, con un ServerContext (src/admin/context.ts):
                               admin-tools      ciclo de vida, comandos, presentación, automatización, plugins
                               build-tools      construcción, planos, undo
                               pro-tools        triggers, chat filter, snapshot, entidades, scoreboards, notas, perfiles
                               knowledge-tools  comandos por versión
```

| Módulo `src/admin/` | Responsabilidad |
|---|---|
| `rcon.ts` | Cliente RCON propio (paquetes, timeouts, límite de 1446 bytes) |
| `server-manager.ts` | Instalar Paper (con verificación SHA-256), arrancar desacoplado, elegir Java, backups, `server.properties` |
| `context.ts` | Perfil activo, versión, rutas, acceso RCON compartido |
| `automation.ts` | Motor de bienvenida, reglas, triggers, filtro y anuncios (`mcp-automation.json`) cuando McpBridge no está |
| `bridge.ts` | Compila e instala McpBridge desde `bridge/*.java`; envía comandos largos por el puente |
| `builder.ts`, `build-runner.ts` | Formas, prefabs, planos, división de `/fill` grandes, snapshots para undo |
| `plugin-manager.ts` | Búsqueda e instalación desde Modrinth y Hangar; inspección de jars |
| `plugin-dev.ts` | Proyectos de plugins: scaffold, compilación con `javac` contra los jars de Paper, empaquetado |
| `knowledge.ts` | Lee `knowledge/`: árbol de comandos, registros, gamerules, índice de cambios |
| `syntax.ts` | Traduce comandos por versión (`effect`, gamerules renombradas, `place`/`placefeature`…) |

`bridge/` tiene el código Java de **McpBridge**: corre la automatización dentro del server (lee `mcp-automation.json` y lo recarga cuando cambia), bloquea mensajes del filtro, ejecuta comandos largos y guarda plantillas en disco.

## Agregar una herramienta del server

1. Elige el archivo de `src/tools/` según el área. Si no encaja en ninguno, crea uno y regístralo en `src/main.ts`.
2. Regístrala así:
   ```ts
   factory.registerAdminTool('mi-herramienta', 'Qué hace, en inglés y concreto: el modelo elige por esta frase.', {
     player: z.string().describe('Player name'),
   }, async ({ player }) => {
     const out = await ctx.server.command(`data get entity ${player} Pos`);
     return factory.createResponse(out);
   });
   ```
3. Si genera comandos que cambian entre versiones, pásalos por `syntax.ts` y agrega un test en `tests/knowledge.test.ts`.
4. Agrega tests (`tests/admin.test.ts`, `tests/builder.test.ts`…). Usa dobles de RCON y no un server real.
5. `npm run build && npm test && npm run lint`.
6. Regenera el catálogo: `npm run docs:tools` (actualiza `docs/ia/herramientas.md`).
7. Si cambia cómo se usa, actualiza la skill que corresponde en `skills/` y vuelve a instalar con `npm run install-global`.

`ctx.server` es el `ServerManager` activo: `command()`, `commandWithLog()`, `syntax`, `resolveInside()`, `start()`, `stop()`…

## Versión nueva de Minecraft

```bash
npm run build
npm run sync-commands -- --from 26.4        # o --only 26.5
```

El script descarga el jar oficial de Mojang, corre su generador de datos (`--reports`) y regenera `knowledge/commands`, `trees`, `gamerules`, `registries` e `index.json`. Después:
1. `commands-diff {from:"<anterior>", to:"<nueva>"}` para ver qué cambió.
2. Si se renombró algo (como las gamerules en 1.21.11), agrega la traducción en `syntax.ts`, con su test.
3. Actualiza la tabla de "grandes cambios" en `skills/minecraft-versions/SKILL.md`.

No edites `knowledge/` a mano. La excepción es `knowledge/legacy.json` (1.8–1.12), que es curado.

## Skills y documentación

- `skills/<nombre>/SKILL.md`: frontmatter con `name` y `description` (la descripción decide cuándo se activa), y el cuerpo con flujo, tablas y trampas. Mantenlas cortas y accionables.
- `npm run install-global` copia `skills/` a `~/.claude/skills`.
- Cada vez que algo falle de una forma no obvia, anótalo en `docs/ia/limites-y-problemas.md` y en la skill del área.

## Antes de un PR

- [ ] `npm run build`, `npm test` y `npm run lint` en verde
- [ ] `npm run docs:tools` si cambiaron herramientas
- [ ] Skills y docs actualizadas
- [ ] Sin contraseñas, IPs, rutas personales ni datos de jugadores en el diff
