# Jefes con cuerpos propios (BetterModel)

Con [BetterModel](https://modrinth.com/plugin/bettermodel) un mob puede verse con cualquier forma: un gigante de 3 bloques, brazos enormes, animaciones de golpe o de rugido. El modelo es un archivo de Blockbench (`.bbmodel`) y el plugin arma el resource pack.

## 1. Instalar (Paper 1.21.11)

BetterModel 3.x está compilado para **Java 25**. Paper 1.21.11 corre bien con Java 25:

```
server-java {"major":25}        # usa Java 25 en este server (debe estar instalado)
server-restart
plugin-install {"source":"modrinth","id":"bettermodel"}   # baja la versión de Paper, no la de Spigot
server-restart
```

## 2. Crear un modelo

`scripts/bbmodel-humanoid.mjs` genera un humanoide con las proporciones, colores y animaciones que quieras (`idle`, `walk`, `attack`, `roar`, `snap`, `spawn`, `death`):

```
node scripts/bbmodel-humanoid.mjs examples/bettermodel/gigante.json server/plugins/BetterModel/models/gigante.bbmodel gigante.png
```

El PNG es una vista frontal para revisar el diseño antes de usarlo. También puedes abrir el `.bbmodel` en Blockbench y retocarlo.

## 3. Que los jugadores lo vean

BetterModel genera `plugins/BetterModel/build.zip` al arrancar, pero no lo sirve por sí mismo. Usa `resource-pack-host`: levanta un servidor HTTP local y apunta `server.properties` al pack. Luego reinicia el server. Para jugadores de otra PC, pasa `publicHost` con tu IP.

## 4. Usarlo desde un show (consola / RCON)

`/bm spawn` solo funciona para jugadores, así que los scripts no pueden usarlo. El addon `ModelCommands/` (aquí está su código) da comandos de consola que aceptan UUID o selector:

```
/mcpmodel attach <modelo> <uuid|selector> [escala]
/mcpmodel anim <uuid|selector> <animación> [once|loop|hold] [velocidad]
/mcpmodel stop <uuid|selector> <animación>
/mcpmodel remove <uuid|selector>
/mcpmodel list
```

Compílalo con `plugin-dev-addon {target:"BetterModel", name:"ModelCommands"}`, copia estos archivos con `plugin-dev-write` y ejecuta `plugin-dev-build`.

Receta para un jefe: `summon` con un `UUID` fijo, después `mcpmodel attach`, y por último `mcpmodel anim <uuid> spawn once`. `examples/fx/test-portal.mjs --model gigante` hace todo esto saliendo de un portal.
