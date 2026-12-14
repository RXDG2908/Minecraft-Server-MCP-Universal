# CLAUDE.md: guía rápida para Claude y otros agentes

Este repo es **Minecraft Server MCP Universal**: un servidor MCP (TypeScript, Node 20+) que da control total de un servidor de Minecraft Java (Paper) por RCON y por sus archivos. Tiene 86 herramientas de administración (incluidos mapas reales desde OpenStreetMap, la música: audio/MIDI → notas de piano → note blocks, y un taller de plugins con biblioteca curada, recomendaciones y actualizaciones) y un bot Mineflayer opcional.

## Si vas a USAR el MCP (manejar un server de Minecraft)

1. Lee la skill que corresponde. Están en `skills/` y, si el repo se instaló con `npm run install-global`, también en `~/.claude/skills`:
   - `minecraft-admin`: administrar, automatizar, plugins (taller: `plugin-library`, `plugin-recommend`), música, skins
   - `minecraft-builder`: construir
   - `minecraft-plugin-dev`: escribir plugins en Java
   - `minecraft-versions`: sintaxis exacta por versión
   - `minecraft-shows`: shows, eventos en vivo y música de los jugadores (`music-*`)
2. Empieza siempre igual: `server-status` → `server-notes` (sin argumentos, para recordar lo que se hizo antes) → `mc-version`.
3. Antes de escribir un comando del que no estés 100 % seguro: `commands-search` o `commands-validate`. Los ids exactos se buscan con `registry-search`. **No escribas comandos de memoria**: la sintaxis cambia mucho entre versiones.
4. Guarda coordenadas, decisiones y pendientes con `server-notes {key, value}`.

Las herramientas MCP se llaman `mcp__minecraft-admin__<herramienta>`. Desde una terminal puedes llamarlas así:

```bash
node scripts/mcp-call.mjs server-status '{}'
node scripts/mcp-call.mjs server-command '{"command":"list"}'
```

Guía completa: [`docs/ia/usar-el-mcp.md`](docs/ia/usar-el-mcp.md). Catálogo: [`docs/ia/herramientas.md`](docs/ia/herramientas.md).

## Reglas que no se rompen

- **Nunca muestres la contraseña de RCON** ni otra clave con `password` o `secret`, ni en el chat ni en logs.
- **El EULA de Minecraft lo acepta el usuario**, nunca tú. Pregunta antes de `server-install {acceptEula:true}`.
- **Pide confirmación** antes de banear, matar entidades en masa, resetear o borrar mundos, o quitar plugins. Haz `server-backup` antes de cambios grandes.
- `online-mode=false` solo para uso local. Antes de abrir el server al público, recomienda `online-mode=true` y la whitelist.
- **No transcribas música con derechos de autor** (temas de películas, canciones pop) a note blocks. Compón algo original, usa los discos del juego o una melodía que el usuario escribió.
- No descompiles ni redistribuyas plugins de terceros. Extiéndelos con `plugin-dev-addon`.
- No pongas datos personales (nombres reales, emails, IPs) en archivos que se suban al repo.

## Si vas a DESARROLLAR el repo

```bash
npm install
npm run build      # tsc → dist/
npm test           # ava; deben pasar todos
npm run lint       # eslint, 0 errores
```

| Carpeta | Qué hay |
|---|---|
| `src/main.ts`, `src/config.ts` | Arranque y opciones de línea de comandos (`--no-bot`, `--server-dir`, `--rcon-*`, …) |
| `src/tool-factory.ts` | Registro de herramientas (`registerTool`, `registerAdminTool`) |
| `src/tools/*-tools.ts` | Herramientas: `admin-tools`, `build-tools`, `knowledge-tools`, `pro-tools`; las demás son del bot |
| `src/admin/` | Lógica: `music.ts` (audio/MIDI → notas → note blocks), `rcon.ts`, `server-manager.ts`, `automation.ts`, `builder.ts`, `plugin-dev.ts`, `knowledge.ts`, `syntax.ts` (traducción de comandos por versión), `bridge.ts` |
| `bridge/` | Código Java del plugin compañero McpBridge |
| `knowledge/` | Árbol de comandos, gamerules y registros de 52 versiones (se genera, no se edita a mano). `plugin-catalog.json` sí se edita a mano: es la biblioteca de plugins |
| `skills/` | Skills de Claude que se instalan con `install-global` |
| `examples/supershow/` | Show en vivo completo: plugin SuperShow y scripts |
| `scripts/` | `install-global.mjs`, `mcp-call.mjs`, `sync-commands.mjs` |
| `tests/` | Tests con ava |

Detalles en [`docs/ia/desarrollar.md`](docs/ia/desarrollar.md). Los problemas conocidos (límite de 1446 bytes de RCON, gamerules renombradas en 1.21.11, etc.) están en [`docs/ia/limites-y-problemas.md`](docs/ia/limites-y-problemas.md).

## Estilo

- Usuarios y documentación en español. Skills y código en inglés.
- Mensajes de commit claros, en inglés o español.
- Cuando aprendas algo nuevo rompiendo algo, agrégalo a la skill o a `docs/ia/limites-y-problemas.md`, para que el próximo Claude no tropiece igual.
