package com.mcpserver.mcpbridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import net.kyori.adventure.title.Title;
import org.bukkit.Bukkit;
import org.bukkit.NamespacedKey;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.PlayerDeathEvent;
import org.bukkit.event.player.PlayerAdvancementDoneEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;
import org.bukkit.scheduler.BukkitTask;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.Normalizer;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Runs the minecraft-mcp automation (mcp-automation.json in the server folder) inside the server, 24/7:
 * welcome, goodbye, rules, chat commands, announcements, triggers (join, first-join, leave, chat, death,
 * advancement, interval) and the chat filter. The file is reloaded automatically when the MCP edits it.
 * "log" triggers stay in the MCP (they read the console log).
 */
final class Automation implements Listener {
    private static final LegacyComponentSerializer LEGACY = LegacyComponentSerializer.legacySection();
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\w+)}");

    private final McpBridge plugin;
    private final File file;
    private long lastModified = -1;
    private JsonObject cfg = new JsonObject();
    private final List<BukkitTask> timers = new ArrayList<>();
    private final Map<String, Long> cooldowns = new ConcurrentHashMap<>();
    private final Map<String, Integer> warnings = new ConcurrentHashMap<>();
    private int fired = 0;

    Automation(McpBridge plugin) {
        this.plugin = plugin;
        this.file = new File(Bukkit.getWorldContainer(), "mcp-automation.json");
    }

    void start() {
        Bukkit.getPluginManager().registerEvents(this, plugin);
        reload();
        // pick up changes written by the MCP without a command
        Bukkit.getScheduler().runTaskTimer(plugin, () -> {
            if (file.exists() && file.lastModified() != lastModified) reload();
        }, 40L, 40L);
    }

    String status() {
        int triggers = arr(cfg, "triggers").size();
        return "automation " + (file.exists() ? "loaded" : "no-config") + " triggers=" + triggers
            + " welcome=" + bool(obj(cfg, "welcome"), "enabled", false)
            + " filter=" + bool(obj(cfg, "chatFilter"), "enabled", false) + " fired=" + fired;
    }

    synchronized String reload() {
        try {
            if (!file.exists()) {
                cfg = new JsonObject();
            } else {
                cfg = JsonParser.parseString(Files.readString(file.toPath(), StandardCharsets.UTF_8)).getAsJsonObject();
                lastModified = file.lastModified();
            }
        } catch (Exception e) {
            plugin.getLogger().warning("mcp-automation.json not loaded: " + e.getMessage());
            return "error: " + e.getMessage();
        }
        for (BukkitTask t : timers) t.cancel();
        timers.clear();
        for (JsonElement el : arr(cfg, "announcements")) {
            JsonObject a = el.getAsJsonObject();
            long ticks = (long) (Math.max(1, num(a, "intervalMinutes", 10)) * 1200L);
            timers.add(Bukkit.getScheduler().runTaskTimer(plugin, () -> announce(a), ticks, ticks));
        }
        for (JsonElement el : arr(cfg, "triggers")) {
            JsonObject t = el.getAsJsonObject();
            if (!bool(t, "enabled", true) || !"interval".equals(str(t, "event"))) continue;
            long ticks = (long) (Math.max(1, num(t, "intervalMinutes", 10)) * 1200L);
            timers.add(Bukkit.getScheduler().runTaskTimer(plugin, () -> runTrigger(t, new HashMap<>(), new String[0]), ticks, ticks));
        }
        return status();
    }

    // ---------- events ----------

    @EventHandler
    public void onJoin(PlayerJoinEvent e) {
        Player p = e.getPlayer();
        String name = p.getName();
        boolean first = !p.hasPlayedBefore() && !containsIgnoreCase(arr(cfg, "seenPlayers"), name);
        // give the client a moment to finish loading before titles
        Bukkit.getScheduler().runTaskLater(plugin, () -> {
            if (!p.isOnline()) return;
            Map<String, String> vars = vars(name);
            JsonObject w = obj(cfg, "welcome");
            if (bool(w, "enabled", false) && (!bool(w, "firstJoinOnly", false) || first)) welcome(p, w, vars, first);
            JsonObject r = obj(cfg, "rules");
            if (bool(r, "enabled", false) && bool(r, "showOnFirstJoin", true) && first) sendRules(p);
            fire("join", name, vars);
            if (first) fire("first-join", name, vars);
        }, 30L);
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent e) {
        String name = e.getPlayer().getName();
        Map<String, String> vars = vars(name);
        String bye = str(cfg, "goodbye");
        if (bye != null && !bye.isEmpty()) Bukkit.broadcast(text(bye, vars));
        fire("leave", name, vars);
    }

    @EventHandler
    public void onDeath(PlayerDeathEvent e) {
        String name = e.getPlayer().getName();
        Component msg = e.deathMessage();
        String text = msg == null ? name + " died" : plain(msg);
        Map<String, String> vars = vars(name);
        vars.put("message", sanitize(text));
        fire("death", text, vars);
    }

    @EventHandler
    public void onAdvancement(PlayerAdvancementDoneEvent e) {
        var display = e.getAdvancement().getDisplay();
        if (display == null || !display.doesAnnounceToChat()) return;
        String adv = plain(display.title());
        Map<String, String> vars = vars(e.getPlayer().getName());
        vars.put("advancement", sanitize(adv));
        fire("advancement", adv, vars);
    }

    @EventHandler(priority = EventPriority.LOWEST, ignoreCancelled = true)
    public void onChat(AsyncChatEvent e) {
        Player p = e.getPlayer();
        String name = p.getName();
        String message = plain(e.message());

        // chat filter: block the message itself
        JsonObject f = obj(cfg, "chatFilter");
        if (bool(f, "enabled", false) && containsBadWord(message, arr(f, "words"))) {
            e.setCancelled(true);
            int count = warnings.merge(name.toLowerCase(Locale.ROOT), 1, Integer::sum);
            int max = (int) num(f, "maxWarnings", 3);
            Map<String, String> vars = vars(name);
            vars.put("count", String.valueOf(count));
            vars.put("max", String.valueOf(max));
            String action = str(f, "action") == null ? "kick" : str(f, "action");
            sync(() -> {
                if (count >= max && !"none".equals(action)) {
                    warnings.remove(name.toLowerCase(Locale.ROOT));
                    String reason = strip(format(def(str(f, "actionReason"), "Lenguaje inapropiado"), vars));
                    dispatch(action + " " + name + " " + reason);
                } else {
                    p.sendMessage(text(def(str(f, "warnMessage"), "&c{player}, cuida tu lenguaje. Advertencia {count}/{max}."), vars));
                }
            });
            return;
        }

        Map<String, String> vars = vars(name);
        vars.put("message", sanitize(message));
        sync(() -> {
            fire("chat", message, vars);
            String trigger = message.trim().split("\\s+")[0].toLowerCase(Locale.ROOT);
            JsonObject r = obj(cfg, "rules");
            if (bool(r, "enabled", false) && containsIgnoreCase(arr(r, "triggers"), trigger)) {
                sendRules(p);
                return;
            }
            JsonObject cc = obj(cfg, "chatCommands");
            if (cc.has(trigger) && cc.get(trigger).isJsonArray()) {
                for (JsonElement l : cc.getAsJsonArray(trigger)) p.sendMessage(text(l.getAsString(), vars));
            }
        });
    }

    // ---------- actions ----------

    private void welcome(Player p, JsonObject w, Map<String, String> vars, boolean first) {
        String title = str(w, "title"), sub = str(w, "subtitle");
        if (title != null || sub != null) {
            p.showTitle(Title.title(text(def(title, ""), vars), text(def(sub, ""), vars),
                Title.Times.times(Duration.ofMillis(500), Duration.ofMillis(3500), Duration.ofMillis(1000))));
        }
        String bar = str(w, "actionbar");
        if (bar != null) p.sendActionBar(text(bar, vars));
        for (JsonElement l : arr(w, "chat")) p.sendMessage(text(l.getAsString(), vars));
        String bc = str(w, "broadcast");
        if (bc != null) for (Player o : Bukkit.getOnlinePlayers()) if (!o.equals(p)) o.sendMessage(text(bc, vars));
        String sound = str(w, "sound");
        if (sound != null) p.playSound(p.getLocation(), sound.contains(":") ? sound : "minecraft:" + sound, 1f, 1f);
        for (JsonElement el : arr(w, "effects")) {
            JsonObject ef = el.getAsJsonObject();
            PotionEffectType type = effect(str(ef, "effect"));
            if (type != null) p.addPotionEffect(new PotionEffect(type, (int) num(ef, "seconds", 30) * 20, (int) num(ef, "amplifier", 0), true, false));
        }
        for (JsonElement c : arr(w, "commands")) dispatch(format(c.getAsString(), vars));
        if (first) for (JsonElement c : arr(w, "firstJoinCommands")) dispatch(format(c.getAsString(), vars));
    }

    void sendRules(Player p) {
        JsonObject r = obj(cfg, "rules");
        JsonArray lines = arr(r, "lines");
        if (lines.isEmpty()) return;
        Map<String, String> vars = vars(p.getName());
        p.sendMessage(text(def(str(r, "header"), "&6&l=== Reglas del servidor ==="), vars));
        for (int i = 0; i < lines.size(); i++) p.sendMessage(text("&e" + (i + 1) + ". &f" + lines.get(i).getAsString(), vars));
    }

    private void announce(JsonObject a) {
        Map<String, String> vars = vars("");
        Bukkit.broadcast(text(def(str(a, "message"), ""), vars));
        String title = str(a, "title");
        String sound = str(a, "sound");
        for (Player p : Bukkit.getOnlinePlayers()) {
            if (title != null) p.showTitle(Title.title(text(title, vars), Component.empty()));
            if (sound != null) p.playSound(p.getLocation(), sound.contains(":") ? sound : "minecraft:" + sound, 1f, 1f);
        }
    }

    private void fire(String event, String text, Map<String, String> vars) {
        for (JsonElement el : arr(cfg, "triggers")) {
            JsonObject t = el.getAsJsonObject();
            if (!bool(t, "enabled", true) || !event.equals(str(t, "event"))) continue;
            String[] groups = new String[0];
            String match = str(t, "match");
            if (match != null && !match.isEmpty()) {
                Matcher m;
                try {
                    m = Pattern.compile(match, Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE).matcher(text);
                } catch (Exception ex) {
                    continue;
                }
                if (!m.find()) continue;
                groups = new String[m.groupCount()];
                for (int i = 0; i < groups.length; i++) groups[i] = m.group(i + 1) == null ? "" : m.group(i + 1);
            }
            runTrigger(t, vars, groups);
        }
    }

    private void runTrigger(JsonObject t, Map<String, String> vars, String[] groups) {
        long cd = (long) num(t, "cooldownSeconds", 0);
        if (cd > 0) {
            String key = str(t, "id") + (bool(t, "perPlayer", false) && vars.containsKey("player") ? ":" + vars.get("player") : "");
            long now = System.currentTimeMillis();
            if (cooldowns.getOrDefault(key, 0L) > now) return;
            cooldowns.put(key, now + cd * 1000);
        }
        Map<String, String> all = new HashMap<>(vars);
        for (int i = 0; i < groups.length; i++) all.put(String.valueOf(i + 1), sanitize(groups[i]));
        fired++;
        for (JsonElement c : arr(t, "commands")) dispatch(format(c.getAsString(), all));
    }

    // ---------- helpers ----------

    private void sync(Runnable r) {
        if (Bukkit.isPrimaryThread()) r.run();
        else Bukkit.getScheduler().runTask(plugin, r);
    }

    private void dispatch(String command) {
        String c = command.startsWith("/") ? command.substring(1) : command;
        sync(() -> {
            try {
                Bukkit.dispatchCommand(Bukkit.getConsoleSender(), c);
            } catch (Exception e) {
                plugin.getLogger().warning("Automation command failed: " + c + " -> " + e.getMessage());
            }
        });
    }

    private Map<String, String> vars(String player) {
        Map<String, String> v = new HashMap<>();
        v.put("player", player);
        v.put("online", String.valueOf(Bukkit.getOnlinePlayers().size()));
        return v;
    }

    static String format(String s, Map<String, String> vars) {
        Matcher m = PLACEHOLDER.matcher(s);
        StringBuilder sb = new StringBuilder();
        while (m.find()) m.appendReplacement(sb, Matcher.quoteReplacement(vars.getOrDefault(m.group(1), m.group(0))));
        m.appendTail(sb);
        return sb.toString().replaceAll("&([0-9a-fk-orA-FK-OR])", "§$1");
    }

    private static Component text(String s, Map<String, String> vars) {
        return LEGACY.deserialize(format(s, vars));
    }

    private static String plain(Component c) {
        return PlainTextComponentSerializer.plainText().serialize(c);
    }

    private static String strip(String s) {
        return s.replaceAll("§.", "");
    }

    private static String sanitize(String s) {
        return s.replaceAll("[^\\w .,:!?#@-]", "");
    }

    private static boolean containsBadWord(String message, JsonArray words) {
        String norm = Normalizer.normalize(message.toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        for (JsonElement w : words) {
            String word = Pattern.quote(w.getAsString().toLowerCase(Locale.ROOT));
            if (Pattern.compile("(^|\\W)" + word + "(\\W|$)").matcher(norm).find()) return true;
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    private static PotionEffectType effect(String name) {
        if (name == null) return null;
        String key = name.toLowerCase(Locale.ROOT).replace("minecraft:", "");
        PotionEffectType t = PotionEffectType.getByKey(NamespacedKey.minecraft(key));
        return t != null ? t : PotionEffectType.getByName(key);
    }

    private static boolean containsIgnoreCase(JsonArray a, String s) {
        for (JsonElement e : a) if (e.isJsonPrimitive() && e.getAsString().equalsIgnoreCase(s)) return true;
        return false;
    }

    private static JsonObject obj(JsonObject o, String k) {
        return o != null && o.has(k) && o.get(k).isJsonObject() ? o.getAsJsonObject(k) : new JsonObject();
    }

    private static JsonArray arr(JsonObject o, String k) {
        return o != null && o.has(k) && o.get(k).isJsonArray() ? o.getAsJsonArray(k) : new JsonArray();
    }

    private static String str(JsonObject o, String k) {
        return o != null && o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsString() : null;
    }

    private static double num(JsonObject o, String k, double d) {
        try {
            return o != null && o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsDouble() : d;
        } catch (Exception e) {
            return d;
        }
    }

    private static boolean bool(JsonObject o, String k, boolean d) {
        return o != null && o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsBoolean() : d;
    }

    private static String def(String s, String d) {
        return s == null ? d : s;
    }
}
