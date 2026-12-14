---
name: minecraft-plugin-dev
description: Create, compile, install and improve Paper/Spigot Minecraft plugins in Java through the minecraft-admin MCP (plugin-dev-* tools) - custom commands, server rules enforced in-game (no PvP in spawn, protected zones, banned items, custom drops), events, GUIs, custom items, minigames, scoreboards, addons that extend third-party plugins. Use when the user wants a feature no existing plugin covers, wants "su propio plugin", wants to improve/extend a plugin, or wants rules/mechanics that must work 24/7 without Claude running.
---

# Minecraft plugin development

Plugins are built **inside the server folder** with the JDK. They compile against the server's own Paper jars, so you need no Gradle or Maven. The server must have been started at least once, which extracts `versions/` and `libraries/`.

## Version
`plugin-dev-build` compiles with the `--release` that matches the server version: Java 8/16/17/21, or 25 for 26.x. It also sets `api-version`. APIs change: Adventure `Component` exists from Paper 1.16.5+. On older servers, use `ChatColor`/`String`. Use `mc-version` before you write code.

The **McpBridge** companion plugin (`bridge-install`) is a complete example of a plugin built with this same pipeline.

## Loop
1. `plugin-dev-create { name: "SpawnRules", commands:[{name:"reglas"}], description }`. This scaffolds `plugin.yml`, `config.yml` and the main class in package `com.mcpserver.<lowercasename>`.
2. `plugin-dev-write` for the real code:
   - Java files: `"SpawnRules.java"`, `"listeners/PvpListener.java"`
   - Resources: `"plugin.yml"`, `"config.yml"`, `"messages.yml"`
3. `plugin-dev-build { project, restart: true }`. It compiles, packages the jar, installs it into `plugins/`, restarts the server and returns the load log.
4. If the build fails, read the javac errors, fix them with `plugin-dev-write`, and rebuild. Repeat until it's green.
5. Check that it loaded (`plugin-list`, `server-logs {filter:"SpawnRules"}`), then test it in-game (`server-command`).
6. Note what the plugin does in `server-notes`.

Use `plugin-dev-read` and `plugin-dev-list` to see a project's current state before editing it. Always rewrite whole files.

## API rules (Paper 1.21, Java 21)
- Main class: `public final class X extends JavaPlugin`. Register listeners in `onEnable` (`getServer().getPluginManager().registerEvents(listener, this)`).
- Every command must be declared in `plugin.yml` under `commands:`. Handle it with `onCommand`, or `getCommand("x").setExecutor(...)`.
- Text: Adventure `net.kyori.adventure.text.Component` + `NamedTextColor`, or the template's `color("&a...")` helper (legacy codes).
- Don't block the main thread. Use `getServer().getScheduler().runTaskTimer(this, () -> {...}, 0L, 20L)` for repeating tasks.
- Store settings in `config.yml` (`getConfig().getInt("path", default)`, `saveDefaultConfig()`), so admins can tune them without recompiling.
- Permissions: declare them in `plugin.yml` under `permissions:` and check them with `player.hasPermission("spawnrules.bypass")`.
- To depend on another plugin (Vault, LuckPerms, PlaceholderAPI), put its jar in `plugins/` and add `depend`/`softdepend`. The classpath picks it up automatically.

## Common building blocks
- Area rule: on `EntityDamageByEntityEvent`, if both are players and the victim's location is within N blocks of spawn (`getWorld().getSpawnLocation().distance(...)`), cancel the event.
- Banned items: on `PlayerInteractEvent` / `BlockPlaceEvent`, check `getType()` against a list from config, cancel, and send a message.
- Custom item: an `ItemStack` + `ItemMeta` (displayName, lore, `PersistentDataContainer` key). React to it in `PlayerInteractEvent`.
- GUI menu: `Bukkit.createInventory(null, 27, Component.text("Menu"))`. Handle `InventoryClickEvent` and cancel it.
- Join flow: `PlayerJoinEvent` → `player.showTitle(Title.title(...))`, `player.addPotionEffect(...)`.
- Cooldowns: `Map<UUID, Long>`.

## Improving existing plugins
- `plugin-inspect { file: "X.jar" }` shows its plugin.yml (commands, permissions), its resources and its packages. `entry: "config.yml"` reads a default file from inside the jar.
- Most improvements are config edits: `server-file-read/write plugins/<Name>/config.yml`, then the plugin's reload command, or a restart.
- For new behaviour, use `plugin-dev-addon { target: "EssentialsX", name: "EssentialsExtras" }`. It creates a plugin that softdepends on the target and can call its API and listen to its events.
- Don't decompile or redistribute other people's plugins. Extend them instead.

## No-Java alternative
For simple logic, install **Skript** (`plugin-install`) and write `.sk` files to `plugins/Skript/scripts/` with `server-file-write`, then `server-command "sk reload all"`. For one-off event → command rules while Claude is running, `trigger-set` is enough.
