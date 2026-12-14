package com.mcpserver.supershow;

import com.destroystokyo.paper.event.player.PlayerJumpEvent;
import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.bossbar.BossBar;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import net.kyori.adventure.title.Title;
import org.bukkit.Bukkit;
import org.bukkit.Color;
import org.bukkit.FireworkEffect;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.Particle;
import org.bukkit.Sound;
import org.bukkit.World;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.enchantments.Enchantment;
import org.bukkit.entity.Display;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Firework;
import org.bukkit.entity.Player;
import org.bukkit.entity.TextDisplay;
import org.bukkit.entity.Zombie;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.event.entity.EntityPickupItemEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.FireworkMeta;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.LeatherArmorMeta;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scoreboard.Criteria;
import org.bukkit.scoreboard.DisplaySlot;
import org.bukkit.scoreboard.Objective;
import org.bukkit.scoreboard.Scoreboard;
import org.bukkit.scoreboard.Team;
import org.bukkit.util.Transformation;
import org.bukkit.util.Vector;
import org.joml.AxisAngle4f;
import org.joml.Vector3f;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * SuperShow: live show engine for minecraft-mcp. Driven by Claude through RCON (/ss ...).
 * Player slots with colors, head holograms with live points, particle effects that follow players,
 * live sidebar/bossbar/actionbar, timed minigames with automatic scoring, chat quiz, podium.
 */
public final class SuperShow extends JavaPlugin implements Listener {
    private static final LegacyComponentSerializer LEGACY = LegacyComponentSerializer.legacyAmpersand();

    // ---- player slots ----
    private record Slot(String key, String label, NamedTextColor color, Color rgb) {}
    private static final Slot[] SLOTS = {
        new Slot("rojo", "Rojo", NamedTextColor.RED, Color.fromRGB(255, 60, 60)),
        new Slot("verde", "Verde", NamedTextColor.GREEN, Color.fromRGB(60, 255, 90)),
        new Slot("azul", "Azul", NamedTextColor.AQUA, Color.fromRGB(60, 170, 255)),
        new Slot("oro", "Oro", NamedTextColor.GOLD, Color.fromRGB(255, 200, 40)),
        new Slot("rosa", "Rosa", NamedTextColor.LIGHT_PURPLE, Color.fromRGB(255, 90, 220)),
        new Slot("blanco", "Blanco", NamedTextColor.WHITE, Color.fromRGB(240, 240, 240))
    };
    private final Map<UUID, Integer> slotOf = new LinkedHashMap<>();
    private final Map<UUID, Integer> points = new ConcurrentHashMap<>();
    private final Map<UUID, String> fx = new ConcurrentHashMap<>();
    private final Map<UUID, TextDisplay> holo = new HashMap<>();
    private final Map<String, Location> positions = new HashMap<>();
    private UUID crowned;
    private int expected = 3;
    private boolean announcedFull = false;

    // ---- live UI ----
    private Scoreboard board;
    private Objective sidebar;
    private final BossBar bar = BossBar.bossBar(Component.text("SUPER SHOW"), 1f, BossBar.Color.PURPLE, BossBar.Overlay.NOTCHED_10);
    private TextDisplay leaderboard;
    private TextDisplay stage;
    private long showStart = System.currentTimeMillis();
    private final Map<UUID, org.bukkit.entity.LivingEntity> pets = new HashMap<>();
    // ---- floor piano + Simon says ----
    private static final int[] NOTES = {1, 3, 5, 6, 8, 10, 11, 13, 15, 17, 18, 20, 22, 23};
    private static final String[] NOTE_NAMES = {"Sol", "La", "Si", "Do", "Re", "Mi", "Fa", "Sol", "La", "Si", "Do", "Re", "Mi", "Fa"};
    private Location pianoBase;
    private int pianoCount;
    private Material[][] keyMat;
    private final Map<UUID, Integer> lastKey = new HashMap<>();
    private int[] simon;
    private int simonPts = 20;
    private final Map<UUID, Integer> simonProg = new HashMap<>();
    private long tick = 0;

    // ---- games ----
    private String game;          // jumps | diamonds | mobs | quiz
    private String gameTitle = "";
    private long gameEnd, gameStart;
    private final Map<UUID, Integer> gameScore = new ConcurrentHashMap<>();
    private Location gameArea;
    private String quizAnswer;
    private int quizPoints = 15;

    @Override
    public void onEnable() {
        getServer().getPluginManager().registerEvents(this, this);
        board = Bukkit.getScoreboardManager().getMainScoreboard();
        Objective old = board.getObjective("supershow");
        if (old != null) old.unregister();
        sidebar = board.registerNewObjective("supershow", Criteria.DUMMY, grad("★ SUPER SHOW ★", 0xFF55FF, 0x55FFFF, true));
        sidebar.setDisplaySlot(DisplaySlot.SIDEBAR);
        for (String entry : board.getEntries()) if (Bukkit.getPlayerExact(entry) == null) board.resetScores(entry);
        for (Slot s : SLOTS) {
            Team t = board.getTeam("ss_" + s.key());
            if (t == null) t = board.registerNewTeam("ss_" + s.key());
            t.color(s.color());
            t.prefix(Component.text("[" + s.label() + "] ", s.color(), TextDecoration.BOLD));
            t.setOption(Team.Option.NAME_TAG_VISIBILITY, Team.OptionStatus.NEVER);
        }
        for (Player p : Bukkit.getOnlinePlayers()) register(p, false);
        Bukkit.getScheduler().runTaskTimer(this, this::fastTick, 1L, 2L);
        Bukkit.getScheduler().runTaskTimer(this, this::uiTick, 5L, 10L);
        getLogger().info("SuperShow ready");
    }

    @Override
    public void onDisable() {
        for (TextDisplay d : holo.values()) if (d != null) d.remove();
        if (leaderboard != null) leaderboard.remove();
        if (stage != null) stage.remove();
        for (org.bukkit.entity.LivingEntity pet : pets.values()) pet.remove();
        for (Player p : Bukkit.getOnlinePlayers()) p.hideBossBar(bar);
    }

    // ================= players =================

    @EventHandler
    public void onJoin(PlayerJoinEvent e) {
        Bukkit.getScheduler().runTaskLater(this, () -> register(e.getPlayer(), true), 20L);
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent e) {
        TextDisplay d = holo.remove(e.getPlayer().getUniqueId());
        if (d != null) d.remove();
        org.bukkit.entity.LivingEntity pet = pets.remove(e.getPlayer().getUniqueId());
        if (pet != null) pet.remove();
        // someone left: announce "complete" again when the group is back to full
        if (Bukkit.getOnlinePlayers().size() - 1 < expected) announcedFull = false;
        board.resetScores(e.getPlayer().getName());
        for (Slot sl : SLOTS) { Team t = board.getTeam("ss_" + sl.key()); if (t != null) t.removeEntry(e.getPlayer().getName()); }
        getLogger().info("SUPERSHOW QUIT " + e.getPlayer().getName());
    }

    private void register(Player p, boolean greet) {
        UUID id = p.getUniqueId();
        // colors go to the players that are online: first free slot (rojo, verde, azul, ...)
        java.util.Set<Integer> used = new java.util.HashSet<>();
        for (Player o : Bukkit.getOnlinePlayers()) if (!o.equals(p) && slotOf.containsKey(o.getUniqueId())) used.add(slotOf.get(o.getUniqueId()));
        Integer mine = slotOf.get(id);
        if (mine == null || used.contains(mine)) {
            int free = 0;
            while (used.contains(free) && free < SLOTS.length - 1) free++;
            slotOf.put(id, free);
        }
        points.putIfAbsent(id, 0);
        fx.putIfAbsent(id, "trail");
        Slot s = slot(p);
        Team t = board.getTeam("ss_" + s.key());
        if (t != null) t.addEntry(p.getName());
        sidebar.getScore(p.getName()).setScore(points.get(id));
        spawnHolo(p);
        p.showBossBar(bar);
        int online = Bukkit.getOnlinePlayers().size();
        getLogger().info("SUPERSHOW JOIN " + p.getName() + " slot=" + s.key() + " online=" + online);
        if (!greet) return;
        p.showTitle(Title.title(grad("¡Hola " + p.getName() + "!", 0xFFFF55, 0xFF55FF, true),
            Component.text("Eres el equipo ", NamedTextColor.GRAY).append(Component.text(s.label(), s.color(), TextDecoration.BOLD)),
            Title.Times.times(ms(300), ms(3000), ms(800))));
        Bukkit.broadcast(Component.text("➤ ", NamedTextColor.DARK_GRAY)
            .append(Component.text(p.getName(), s.color(), TextDecoration.BOLD))
            .append(Component.text(" llegó al show ", NamedTextColor.GRAY))
            .append(Component.text("(" + online + "/" + expected + ")", NamedTextColor.YELLOW)));
        for (Player o : Bukkit.getOnlinePlayers()) o.playSound(o.getLocation(), Sound.ENTITY_PLAYER_LEVELUP, 1f, 1.4f);
        burst(p.getLocation().add(0, 1, 0), s.rgb(), 60);
        if (online >= expected && !announcedFull) {
            announcedFull = true;
            getLogger().info("SUPERSHOW READY players=" + online);
            for (Player o : Bukkit.getOnlinePlayers()) {
                o.showTitle(Title.title(grad("¡ESTAMOS COMPLETOS!", 0x55FF55, 0x55FFFF, true), Component.text("El show está por empezar...", NamedTextColor.WHITE)));
                o.playSound(o.getLocation(), Sound.UI_TOAST_CHALLENGE_COMPLETE, 1f, 1f);
            }
        }
    }

    private Slot slot(Player p) {
        return SLOTS[slotOf.getOrDefault(p.getUniqueId(), 0)];
    }

    private void spawnHolo(Player p) {
        TextDisplay old = holo.remove(p.getUniqueId());
        if (old != null) old.remove();
        TextDisplay d = p.getWorld().spawn(p.getLocation(), TextDisplay.class, td -> {
            td.setBillboard(Display.Billboard.CENTER);
            td.setPersistent(false);
            td.setShadowed(true);
            td.setBackgroundColor(Color.fromARGB(110, 0, 0, 0));
            td.setTransformation(new Transformation(new Vector3f(0f, 0.35f, 0f), new AxisAngle4f(), new Vector3f(1f, 1f, 1f), new AxisAngle4f()));
            td.text(holoText(p));
        });
        p.addPassenger(d);
        p.hideEntity(this, d);
        holo.put(p.getUniqueId(), d);
    }

    private Component holoText(Player p) {
        Slot s = slot(p);
        int pts = points.getOrDefault(p.getUniqueId(), 0);
        Component name = (p.getUniqueId().equals(crowned) ? Component.text("♛ ", NamedTextColor.GOLD) : Component.empty())
            .append(Component.text(p.getName(), s.color(), TextDecoration.BOLD));
        Component line2 = Component.text("⭐ " + pts + " pts  ", NamedTextColor.YELLOW).append(Component.text("#" + rank(p), NamedTextColor.WHITE));
        if (game != null) line2 = line2.append(Component.text("  🎯 " + gameScore.getOrDefault(p.getUniqueId(), 0), NamedTextColor.GREEN));
        return name.append(Component.newline()).append(line2);
    }

    private List<Player> ranking() {
        List<Player> l = new ArrayList<>(Bukkit.getOnlinePlayers());
        l.sort(Comparator.comparingInt((Player x) -> points.getOrDefault(x.getUniqueId(), 0)).reversed());
        return l;
    }

    private int rank(Player p) {
        return ranking().indexOf(p) + 1;
    }

    // ================= ticks =================

    private void fastTick() {
        tick++;
        for (Player p : Bukkit.getOnlinePlayers()) {
            String mode = p.getUniqueId().equals(crowned) && "trail".equals(fx.get(p.getUniqueId())) ? "crown" : fx.getOrDefault(p.getUniqueId(), "off");
            drawFx(p, mode);
            TextDisplay d = holo.get(p.getUniqueId());
            if (d == null || !d.isValid() || !p.getPassengers().contains(d)) spawnHolo(p);
        }
        for (Map.Entry<UUID, org.bukkit.entity.LivingEntity> en : pets.entrySet()) {
            Player p = Bukkit.getPlayer(en.getKey());
            org.bukkit.entity.LivingEntity pet = en.getValue();
            if (p == null || !pet.isValid()) continue;
            double a = tick * 0.12 + (p.getName().hashCode() % 7);
            Location to = p.getLocation().add(Math.cos(a) * 1.6, 1.6 + Math.sin(tick * 0.2) * 0.25, Math.sin(a) * 1.6);
            to.setYaw((float) Math.toDegrees(a) + 180f);
            pet.teleport(to);
            if (tick % 3 == 0) p.getWorld().spawnParticle(Particle.DUST, to, 1, 0, 0, 0, 0, new Particle.DustOptions(slot(p).rgb(), 0.8f));
        }
        if (stage != null && stage.isValid() && tick % 2 == 0) {
            float ang = (float) (tick * 0.08);
            stage.setInterpolationDelay(0);
            stage.setInterpolationDuration(4);
            stage.setTransformation(new Transformation(new Vector3f(), new AxisAngle4f(ang, 0f, 1f, 0f), new Vector3f(4f, 4f, 4f), new AxisAngle4f()));
        }
        if ("diamonds".equals(game) && tick % 3 == 0 && gameArea != null) {
            for (int i = 0; i < 2; i++) {
                Location l = gameArea.clone().add((Math.random() - 0.5) * 20, 14 + Math.random() * 4, (Math.random() - 0.5) * 20);
                l.getWorld().dropItem(l, new ItemStack(Math.random() < 0.15 ? Material.EMERALD : Material.DIAMOND));
                l.getWorld().spawnParticle(Particle.END_ROD, l, 2, 0.1, 0.1, 0.1, 0.01);
            }
        }
        if ("mobs".equals(game) && tick % 15 == 0 && gameArea != null) {
            long alive = gameArea.getWorld().getNearbyEntities(gameArea, 20, 8, 20, en -> en instanceof Zombie && en.getScoreboardTags().contains("ss_mob")).size();
            if (alive < 14) spawnZombie(gameArea.clone().add((Math.random() - 0.5) * 18, 0, (Math.random() - 0.5) * 18));
        }
    }

    private void drawFx(Player p, String mode) {
        if ("off".equals(mode)) return;
        Slot s = slot(p);
        World w = p.getWorld();
        Location base = p.getLocation();
        Particle.DustOptions dust = new Particle.DustOptions(s.rgb(), 1.1f);
        double t = tick * 0.35;
        switch (mode) {
            case "trail" -> {
                if (p.getVelocity().lengthSquared() > 0.01 || tick % 4 == 0) w.spawnParticle(Particle.DUST, base.clone().add(0, 0.15, 0), 3, 0.15, 0.05, 0.15, 0, dust);
            }
            case "halo", "crown" -> {
                Particle.DustOptions d2 = "crown".equals(mode) ? new Particle.DustOptions(Color.fromRGB(255, 215, 0), 0.9f) : dust;
                for (int i = 0; i < 10; i++) {
                    double a = t * 0.5 + i * Math.PI / 5;
                    w.spawnParticle(Particle.DUST, base.clone().add(Math.cos(a) * 0.45, 2.25, Math.sin(a) * 0.45), 1, 0, 0, 0, 0, d2);
                }
                if ("crown".equals(mode) && tick % 6 == 0) w.spawnParticle(Particle.WAX_ON, base.clone().add(0, 2.4, 0), 2, 0.25, 0.05, 0.25, 0);
            }
            case "helix" -> {
                for (int k = 0; k < 2; k++) {
                    double a = t + k * Math.PI;
                    double h = (tick % 20) / 10.0;
                    w.spawnParticle(Particle.DUST, base.clone().add(Math.cos(a) * 0.8, h, Math.sin(a) * 0.8), 1, 0, 0, 0, 0, dust);
                }
            }
            case "aura" -> {
                for (int i = 0; i < 6; i++) {
                    double phi = Math.acos(2 * Math.random() - 1), th = Math.random() * Math.PI * 2;
                    w.spawnParticle(Particle.DUST, base.clone().add(Math.sin(phi) * Math.cos(th) * 1.3, 1 + Math.cos(phi) * 1.3, Math.sin(phi) * Math.sin(th) * 1.3), 1, 0, 0, 0, 0, dust);
                }
            }
            case "wings" -> {
                if (tick % 2 != 0) return;
                double yaw = Math.toRadians(base.getYaw());
                Vector back = new Vector(Math.sin(yaw), 0, -Math.cos(yaw)).multiply(0.35);
                Vector side = new Vector(Math.cos(yaw), 0, Math.sin(yaw));
                double flap = Math.sin(tick * 0.3) * 0.25;
                for (int i = 1; i <= 7; i++) {
                    double x = i * 0.18, y = 1.45 + Math.sin(i / 7.0 * Math.PI) * 0.45 - i * 0.03;
                    for (int sgn = -1; sgn <= 1; sgn += 2) {
                        Location l = base.clone().add(back).add(side.clone().multiply(sgn * x)).add(back.clone().multiply(flap * i / 3.0)).add(0, y, 0);
                        w.spawnParticle(Particle.DUST, l, 1, 0, 0, 0, 0, new Particle.DustOptions(i % 2 == 0 ? Color.WHITE : s.rgb(), 0.9f));
                    }
                }
            }
            case "fire" -> w.spawnParticle(Particle.FLAME, base.clone().add(0, 0.1, 0), 3, 0.25, 0.05, 0.25, 0.01);
            case "music" -> { if (tick % 5 == 0) w.spawnParticle(Particle.NOTE, base.clone().add(0, 2.3, 0), 1, 0.4, 0.1, 0.4, 1); }
            case "love" -> { if (tick % 4 == 0) w.spawnParticle(Particle.HEART, base.clone().add(0, 2.2, 0), 1, 0.4, 0.2, 0.4, 0); }
            default -> { }
        }
    }

    private void uiTick() {
        List<Player> rk = ranking();
        int online = rk.size();
        for (Player p : rk) {
            sidebar.getScore(p.getName()).setScore(points.getOrDefault(p.getUniqueId(), 0));
            TextDisplay d = holo.get(p.getUniqueId());
            if (d != null) d.text(holoText(p));
            Component ab = Component.text("⭐ " + points.getOrDefault(p.getUniqueId(), 0) + " pts", NamedTextColor.YELLOW, TextDecoration.BOLD)
                .append(Component.text("  |  ", NamedTextColor.DARK_GRAY))
                .append(Component.text("#" + rank(p) + " de " + online, NamedTextColor.WHITE))
                .append(Component.text("  |  ", NamedTextColor.DARK_GRAY))
                .append(Component.text("👥 " + online + "/" + expected, NamedTextColor.AQUA));
            if (game != null) {
                ab = ab.append(Component.text("  |  ", NamedTextColor.DARK_GRAY))
                    .append(Component.text("🎯 " + gameScore.getOrDefault(p.getUniqueId(), 0), NamedTextColor.GREEN, TextDecoration.BOLD))
                    .append(Component.text("  ⏱ " + Math.max(0, (gameEnd - System.currentTimeMillis()) / 1000) + "s", NamedTextColor.RED));
            }
            p.sendActionBar(ab);
            p.showBossBar(bar);
        }
        // bossbar: game countdown or lobby status
        if (game != null) {
            long left = gameEnd - System.currentTimeMillis();
            float prog = Math.max(0f, Math.min(1f, left / (float) (gameEnd - gameStart)));
            Player lead = rk.stream().max(Comparator.comparingInt(x -> gameScore.getOrDefault(x.getUniqueId(), 0))).orElse(null);
            bar.name(grad(gameTitle, 0xFFFF55, 0xFF5555, true)
                .append(Component.text("  ⏱ " + Math.max(0, left / 1000) + "s", NamedTextColor.WHITE))
                .append(lead == null ? Component.empty() : Component.text("  👑 " + lead.getName() + " (" + gameScore.getOrDefault(lead.getUniqueId(), 0) + ")", NamedTextColor.GOLD)));
            bar.progress(prog);
            bar.color(prog > 0.5 ? BossBar.Color.GREEN : prog > 0.2 ? BossBar.Color.YELLOW : BossBar.Color.RED);
            if (left <= 5000 && left > 0 && tick % 10 < 5) for (Player p : rk) p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_HAT, 1f, 1.5f);
            if (left <= 0 && !"quiz".equals(game)) endGame();
        } else if (bar.name() == null || tick % 20 == 0) {
            if (!announcedFull) {
                bar.name(Component.text("Esperando jugadores ", NamedTextColor.WHITE).append(Component.text(online + "/" + expected, NamedTextColor.YELLOW, TextDecoration.BOLD)));
                bar.progress(Math.min(1f, online / (float) expected));
                bar.color(BossBar.Color.BLUE);
            }
        }
        if (stage != null && stage.isValid()) {
            long secs = (System.currentTimeMillis() - showStart) / 1000;
            int hue = (int) (tick % 60);
            int c1 = java.awt.Color.HSBtoRGB(hue / 60f, 0.7f, 1f) & 0xFFFFFF, c2 = java.awt.Color.HSBtoRGB(((hue + 20) % 60) / 60f, 0.7f, 1f) & 0xFFFFFF;
            Component t = grad("★ SUPER SHOW ★", c1, c2, true).append(Component.newline())
                .append(Component.text("👥 " + online + " jugadores   ⏱ " + String.format("%02d:%02d", secs / 60, secs % 60), NamedTextColor.WHITE));
            Player lead = rk.isEmpty() ? null : rk.get(0);
            if (lead != null) t = t.append(Component.newline()).append(Component.text("👑 ", NamedTextColor.GOLD)).append(Component.text(lead.getName(), slot(lead).color(), TextDecoration.BOLD)).append(Component.text(" " + points.getOrDefault(lead.getUniqueId(), 0) + " pts", NamedTextColor.YELLOW));
            if (game != null) t = t.append(Component.newline()).append(Component.text(gameTitle + "  " + Math.max(0, (gameEnd - System.currentTimeMillis()) / 1000) + "s", NamedTextColor.RED, TextDecoration.BOLD));
            stage.text(t);
        }
        // leaderboard hologram
        if (leaderboard != null && leaderboard.isValid()) {
            Component c = grad("🏆 RANKING EN VIVO", 0xFFD700, 0xFF8800, true);
            int i = 1;
            for (Player p : rk) {
                String medal = i == 1 ? "🥇" : i == 2 ? "🥈" : i == 3 ? "🥉" : " " + i + ".";
                c = c.append(Component.newline()).append(Component.text(medal + " ", NamedTextColor.WHITE))
                    .append(Component.text(p.getName(), slot(p).color(), TextDecoration.BOLD))
                    .append(Component.text("  " + points.getOrDefault(p.getUniqueId(), 0) + " pts", NamedTextColor.YELLOW));
                i++;
            }
            if (rk.isEmpty()) c = c.append(Component.newline()).append(Component.text("esperando jugadores...", NamedTextColor.GRAY));
            leaderboard.text(c);
        }
    }

    // ================= games =================

    private void startGame(String type, int seconds, CommandSender out) {
        if (game != null) endGame();
        game = type;
        gameScore.clear();
        gameStart = System.currentTimeMillis();
        gameEnd = gameStart + seconds * 1000L;
        gameTitle = switch (type) {
            case "jumps" -> "🐇 ¡SALTA SIN PARAR!";
            case "diamonds" -> "💎 LLUVIA DE DIAMANTES";
            case "mobs" -> "⚔ CAZA DE ZOMBIS";
            case "piano" -> "🎹 PIANO LIBRE";
            default -> "🎮 JUEGO";
        };
        for (Player p : Bukkit.getOnlinePlayers()) {
            gameScore.put(p.getUniqueId(), 0);
            p.showTitle(Title.title(grad(gameTitle, 0xFFFF55, 0xFF5555, true), Component.text(seconds + " segundos · ¡YA!", NamedTextColor.WHITE), Title.Times.times(ms(100), ms(1500), ms(300))));
            p.playSound(p.getLocation(), Sound.ENTITY_ENDER_DRAGON_GROWL, 0.6f, 1.4f);
            if ("mobs".equals(type)) {
                ItemStack sword = new ItemStack(Material.DIAMOND_SWORD);
                ItemMeta m = sword.getItemMeta();
                m.addEnchant(Enchantment.SHARPNESS, 10, true);
                m.displayName(Component.text("Espada del Show", slot(p).color(), TextDecoration.BOLD).decoration(TextDecoration.ITALIC, false));
                m.setUnbreakable(true);
                sword.setItemMeta(m);
                p.getInventory().setItemInMainHand(sword);
            }
        }
        getLogger().info("SUPERSHOW GAME START " + type + " " + seconds + "s");
        out.sendMessage("game " + type + " started for " + seconds + "s");
    }

    private void endGame() {
        String type = game;
        game = null;
        if (type == null) return;
        if ("quiz".equals(type)) { quizAnswer = null; return; }
        if (gameArea != null) {
            for (Entity en : gameArea.getWorld().getNearbyEntities(gameArea, 30, 20, 30)) {
                if (en.getScoreboardTags().contains("ss_mob")) { en.getWorld().spawnParticle(Particle.POOF, en.getLocation(), 10, 0.3, 0.5, 0.3, 0.02); en.remove(); }
                if (en instanceof org.bukkit.entity.Item it && (it.getItemStack().getType() == Material.DIAMOND || it.getItemStack().getType() == Material.EMERALD)) it.remove();
            }
        }
        List<Player> rk = new ArrayList<>(Bukkit.getOnlinePlayers());
        rk.sort(Comparator.comparingInt((Player x) -> gameScore.getOrDefault(x.getUniqueId(), 0)).reversed());
        int[] prize = {30, 20, 10};
        StringBuilder log = new StringBuilder("SUPERSHOW RESULT " + type);
        Bukkit.broadcast(Component.newline().append(grad("━━━ RESULTADOS: " + gameTitle + " ━━━", 0xFFD700, 0xFF55FF, true)));
        for (int i = 0; i < rk.size(); i++) {
            Player p = rk.get(i);
            int sc = gameScore.getOrDefault(p.getUniqueId(), 0);
            int add = i < prize.length && sc > 0 ? prize[i] : (sc > 0 ? 5 : 0);
            points.merge(p.getUniqueId(), add, Integer::sum);
            log.append(" ").append(i + 1).append("=").append(p.getName()).append(":").append(sc);
            String medal = i == 0 ? "🥇" : i == 1 ? "🥈" : i == 2 ? "🥉" : (i + 1) + ".";
            Bukkit.broadcast(Component.text(" " + medal + " ", NamedTextColor.WHITE)
                .append(Component.text(p.getName(), slot(p).color(), TextDecoration.BOLD))
                .append(Component.text(" — " + sc + "  ", NamedTextColor.GRAY))
                .append(Component.text("+" + add + " pts", NamedTextColor.GREEN, TextDecoration.BOLD)));
        }
        getLogger().info(log.toString());
        if (!rk.isEmpty() && gameScore.getOrDefault(rk.get(0).getUniqueId(), 0) > 0) celebrate(rk.get(0), "¡GANÓ " + rk.get(0).getName().toUpperCase(Locale.ROOT) + "!");
        bar.name(grad("★ SUPER SHOW ★", 0xFF55FF, 0x55FFFF, true));
        bar.progress(1f);
        bar.color(BossBar.Color.PURPLE);
        gameScore.clear();
    }

    private void celebrate(Player w, String title) {
        for (Player p : Bukkit.getOnlinePlayers()) {
            p.showTitle(Title.title(grad(title, 0xFFD700, 0xFFFF55, true), Component.text("+ puntos al ranking", NamedTextColor.WHITE)));
            p.playSound(p.getLocation(), Sound.UI_TOAST_CHALLENGE_COMPLETE, 1f, 1f);
        }
        for (int i = 0; i < 5; i++) {
            int k = i;
            Bukkit.getScheduler().runTaskLater(this, () -> firework(w.getLocation().add(Math.cos(k) * 2, 0, Math.sin(k) * 2), slot(w).rgb()), i * 6L);
        }
        burst(w.getLocation().add(0, 1, 0), Color.fromRGB(255, 215, 0), 80);
    }

    @EventHandler
    public void onJump(PlayerJumpEvent e) {
        if (!"jumps".equals(game)) return;
        Player p = e.getPlayer();
        int n = gameScore.merge(p.getUniqueId(), 1, Integer::sum);
        p.getWorld().spawnParticle(Particle.DUST, p.getLocation().add(0, 0.1, 0), 6, 0.3, 0, 0.3, 0, new Particle.DustOptions(slot(p).rgb(), 1.3f));
        if (n % 10 == 0) p.playSound(p.getLocation(), Sound.ENTITY_EXPERIENCE_ORB_PICKUP, 1f, 1.8f);
    }

    @EventHandler
    public void onPickup(EntityPickupItemEvent e) {
        if (!"diamonds".equals(game) || !(e.getEntity() instanceof Player p)) return;
        Material m = e.getItem().getItemStack().getType();
        if (m != Material.DIAMOND && m != Material.EMERALD) return;
        int value = (m == Material.EMERALD ? 3 : 1) * e.getItem().getItemStack().getAmount();
        gameScore.merge(p.getUniqueId(), value, Integer::sum);
        p.playSound(p.getLocation(), Sound.BLOCK_AMETHYST_BLOCK_CHIME, 1f, m == Material.EMERALD ? 2f : 1.4f);
    }

    @EventHandler
    public void onKill(EntityDeathEvent e) {
        if (!e.getEntity().getScoreboardTags().contains("ss_mob")) return;
        e.getDrops().clear();
        e.setDroppedExp(0);
        Player k = e.getEntity().getKiller();
        if (k == null || !"mobs".equals(game)) return;
        gameScore.merge(k.getUniqueId(), e.getEntity().getScoreboardTags().contains("ss_boss") ? 5 : 1, Integer::sum);
        e.getEntity().getWorld().spawnParticle(Particle.DUST, e.getEntity().getLocation().add(0, 1, 0), 25, 0.3, 0.6, 0.3, 0, new Particle.DustOptions(slot(k).rgb(), 1.5f));
        k.playSound(k.getLocation(), Sound.ENTITY_ARROW_HIT_PLAYER, 1f, 1.2f);
    }

    private void spawnZombie(Location l) {
        boolean boss = Math.random() < 0.12;
        l.getWorld().spawn(l, Zombie.class, z -> {
            z.addScoreboardTag("ss_mob");
            if (boss) z.addScoreboardTag("ss_boss");
            z.setAdult();
            z.setShouldBurnInDay(false);
            z.setPersistent(true);
            z.setGlowing(boss);
            z.customName(boss ? Component.text("JEFE +5", NamedTextColor.DARK_RED, TextDecoration.BOLD) : Component.text("Zombi +1", NamedTextColor.GREEN));
            z.setCustomNameVisible(true);
            Color c = Color.fromRGB((int) (Math.random() * 255), (int) (Math.random() * 255), (int) (Math.random() * 255));
            z.getEquipment().setHelmet(boss ? new ItemStack(Material.GOLDEN_HELMET) : leather(Material.LEATHER_HELMET, c));
            z.getEquipment().setChestplate(leather(Material.LEATHER_CHESTPLATE, c));
            if (boss) z.getEquipment().setItemInMainHand(new ItemStack(Material.GOLDEN_AXE));
            z.getEquipment().setHelmetDropChance(0f);
            z.getEquipment().setChestplateDropChance(0f);
            z.getEquipment().setItemInMainHandDropChance(0f);
            if (boss) z.getAttribute(org.bukkit.attribute.Attribute.SCALE).setBaseValue(1.6);
        });
        l.getWorld().spawnParticle(Particle.SMOKE, l.clone().add(0, 1, 0), 15, 0.3, 0.6, 0.3, 0.02);
    }

    private static ItemStack leather(Material m, Color c) {
        ItemStack it = new ItemStack(m);
        LeatherArmorMeta meta = (LeatherArmorMeta) it.getItemMeta();
        meta.setColor(c);
        it.setItemMeta(meta);
        return it;
    }

    // ================= floor piano =================

    @EventHandler
    public void onMove(org.bukkit.event.player.PlayerMoveEvent e) {
        if (pianoBase == null) return;
        Location f = e.getFrom(), t = e.getTo();
        if (f.getBlockX() == t.getBlockX() && f.getBlockY() == t.getBlockY() && f.getBlockZ() == t.getBlockZ()) return;
        Player p = e.getPlayer();
        int idx = -1;
        if (t.getWorld().equals(pianoBase.getWorld()) && t.getBlockY() - 1 == pianoBase.getBlockY()
            && t.getBlockX() >= pianoBase.getBlockX() && t.getBlockX() < pianoBase.getBlockX() + 3
            && t.getBlockZ() >= pianoBase.getBlockZ() && t.getBlockZ() < pianoBase.getBlockZ() + pianoCount) idx = t.getBlockZ() - pianoBase.getBlockZ();
        Integer last = lastKey.put(p.getUniqueId(), idx);
        if (idx < 0 || (last != null && last == idx)) return;
        playKey(p, idx);
    }

    private void playKey(Player p, int idx) {
        float pitch = (float) Math.pow(2, (NOTES[idx] - 12) / 12.0);
        Location kl = new Location(pianoBase.getWorld(), pianoBase.getBlockX() + 1.5, pianoBase.getBlockY() + 1.2, pianoBase.getBlockZ() + idx + 0.5);
        kl.getWorld().playSound(kl, Sound.BLOCK_NOTE_BLOCK_PLING, org.bukkit.SoundCategory.RECORDS, 2.5f, pitch);
        kl.getWorld().playSound(kl, Sound.BLOCK_NOTE_BLOCK_BELL, org.bukkit.SoundCategory.RECORDS, 1.2f, pitch);
        kl.getWorld().spawnParticle(Particle.NOTE, kl.clone().add(0, 1.2, 0), 0, NOTES[idx] / 24.0, 0, 0, 1);
        flashKey(idx);
        if (p == null) return;
        p.sendActionBar(Component.text("🎹 " + NOTE_NAMES[idx], slot(p).color(), TextDecoration.BOLD));
        getLogger().info("SUPERSHOW PIANO " + p.getName() + " " + idx);
        if ("piano".equals(game)) gameScore.merge(p.getUniqueId(), 1, Integer::sum);
        if (simon != null) {
            int prog = simonProg.getOrDefault(p.getUniqueId(), 0);
            if (idx == simon[prog]) {
                prog++;
                if (prog == simon.length) {
                    int[] done = simon;
                    simon = null;
                    simonProg.clear();
                    points.merge(p.getUniqueId(), simonPts, Integer::sum);
                    getLogger().info("SUPERSHOW SIMON WIN " + p.getName() + " len=" + done.length);
                    Bukkit.broadcast(Component.text("🎹 ", NamedTextColor.LIGHT_PURPLE).append(Component.text(p.getName(), slot(p).color(), TextDecoration.BOLD))
                        .append(Component.text(" tocó la melodía perfecta  ", NamedTextColor.WHITE)).append(Component.text("+" + simonPts + " pts", NamedTextColor.GREEN, TextDecoration.BOLD)));
                    celebrate(p, "🎹 ¡" + p.getName().toUpperCase(Locale.ROOT) + " LA TOCÓ!");
                } else {
                    simonProg.put(p.getUniqueId(), prog);
                    p.sendActionBar(Component.text("🎹 " + NOTE_NAMES[idx] + "  ✔ " + prog + "/" + simon.length, NamedTextColor.GREEN, TextDecoration.BOLD));
                }
            } else {
                simonProg.put(p.getUniqueId(), idx == simon[0] ? 1 : 0);
                p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_BASS, 1f, 0.5f);
                p.sendActionBar(Component.text("✖ Esa no era. ¡Desde el inicio!", NamedTextColor.RED, TextDecoration.BOLD));
            }
        }
    }

    private void flashKey(int idx) {
        if (keyMat == null) return;
        for (int dx = 0; dx < 3; dx++) pianoBase.clone().add(dx, 0, idx).getBlock().setType(Material.SEA_LANTERN, false);
        Bukkit.getScheduler().runTaskLater(this, () -> {
            for (int dx = 0; dx < 3; dx++) pianoBase.clone().add(dx, 0, idx).getBlock().setType(keyMat[idx][dx], false);
        }, 5L);
    }

    // ================= chat: team badge, mentions, quiz =================

    @EventHandler
    public void onChat(AsyncChatEvent e) {
        Player p = e.getPlayer();
        String plain = PlainTextComponentSerializer.plainText().serialize(e.message());
        Slot s = slot(p);
        int pts = points.getOrDefault(p.getUniqueId(), 0);
        e.renderer((source, displayName, message, viewer) -> Component.text("[" + pts + "⭐] ", NamedTextColor.YELLOW)
            .append(Component.text(source.getName(), s.color(), TextDecoration.BOLD))
            .append(Component.text(" » ", NamedTextColor.DARK_GRAY))
            .append(message.color(NamedTextColor.WHITE)));
        // mentions
        for (Player o : Bukkit.getOnlinePlayers()) {
            if (o.equals(p)) continue;
            if (plain.toLowerCase(Locale.ROOT).contains(o.getName().toLowerCase(Locale.ROOT))) {
                Bukkit.getScheduler().runTask(this, () -> {
                    o.playSound(o.getLocation(), Sound.BLOCK_NOTE_BLOCK_PLING, 1f, 2f);
                    o.sendActionBar(Component.text("🔔 ", NamedTextColor.YELLOW).append(Component.text(p.getName(), s.color(), TextDecoration.BOLD)).append(Component.text(" te mencionó", NamedTextColor.WHITE)));
                });
            }
        }
        getLogger().info("SUPERSHOW CHAT " + p.getName() + ": " + plain);
        // quiz
        String answer = quizAnswer;
        if ("quiz".equals(game) && answer != null && normalize(plain).contains(answer)) {
            quizAnswer = null;
            Bukkit.getScheduler().runTask(this, () -> {
                if (!"quiz".equals(game)) return;
                game = null;
                points.merge(p.getUniqueId(), quizPoints, Integer::sum);
                getLogger().info("SUPERSHOW QUIZ WIN " + p.getName() + " answer=" + answer);
                Bukkit.broadcast(Component.text("✔ ", NamedTextColor.GREEN, TextDecoration.BOLD).append(Component.text(p.getName(), s.color(), TextDecoration.BOLD))
                    .append(Component.text(" acertó: ", NamedTextColor.WHITE)).append(Component.text(answer, NamedTextColor.AQUA, TextDecoration.BOLD))
                    .append(Component.text("  +" + quizPoints + " pts", NamedTextColor.GREEN)));
                celebrate(p, "¡" + p.getName().toUpperCase(Locale.ROOT) + " ACERTÓ!");
                bar.name(grad("★ SUPER SHOW ★", 0xFF55FF, 0x55FFFF, true));
                bar.progress(1f);
            });
        }
    }

    private static String normalize(String s) {
        return java.text.Normalizer.normalize(s.toLowerCase(Locale.ROOT), java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").trim();
    }

    // ================= commands =================

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] a) {
        if (!sender.isOp() && !(sender instanceof org.bukkit.command.ConsoleCommandSender) && !(sender instanceof org.bukkit.command.RemoteConsoleCommandSender)) {
            sender.sendMessage("SuperShow: solo staff");
            return true;
        }
        try {
            String sub = a.length == 0 ? "status" : a[0].toLowerCase(Locale.ROOT);
            switch (sub) {
                case "status" -> sender.sendMessage(status());
                case "expected" -> { expected = Integer.parseInt(a[1]); announcedFull = Bukkit.getOnlinePlayers().size() >= expected; sender.sendMessage("expected=" + expected); }
                case "fx" -> {
                    String mode = a[2].toLowerCase(Locale.ROOT);
                    for (Player p : targets(a[1])) fx.put(p.getUniqueId(), mode);
                    sender.sendMessage("fx " + mode + " -> " + a[1]);
                }
                case "points" -> {
                    int n = Integer.parseInt(a[3]);
                    for (Player p : targets(a[1])) {
                        if ("set".equals(a[2])) points.put(p.getUniqueId(), n); else points.merge(p.getUniqueId(), n, Integer::sum);
                        if (n > 0 && !"set".equals(a[2])) p.playSound(p.getLocation(), Sound.ENTITY_EXPERIENCE_ORB_PICKUP, 1f, 1.2f);
                    }
                    sender.sendMessage(status());
                }
                case "reset" -> { points.replaceAll((k, v) -> 0); crowned = null; sender.sendMessage("points reset"); }
                case "game" -> {
                    String type = a[1].toLowerCase(Locale.ROOT);
                    int secs = Integer.parseInt(a[2]);
                    if (a.length >= 6) gameArea = new Location(world(sender), Double.parseDouble(a[3]), Double.parseDouble(a[4]), Double.parseDouble(a[5]));
                    else if (gameArea == null) gameArea = world(sender).getSpawnLocation();
                    if ("stop".equals(type)) { endGame(); sender.sendMessage("stopped"); } else startGame(type, secs, sender);
                }
                case "quiz" -> {
                    quizAnswer = normalize(a[1].replace('_', ' '));
                    quizPoints = Integer.parseInt(a[2]);
                    String q = String.join(" ", java.util.Arrays.copyOfRange(a, 3, a.length));
                    game = "quiz";
                    gameTitle = "❓ TRIVIA";
                    gameStart = System.currentTimeMillis();
                    gameEnd = gameStart + 60_000;
                    Bukkit.broadcast(Component.newline().append(grad("❓ PREGUNTA (+" + quizPoints + " pts)", 0x55FFFF, 0xFF55FF, true)));
                    Bukkit.broadcast(LEGACY.deserialize("&f&l" + q));
                    Bukkit.broadcast(Component.text("Responde en el chat. ¡El primero gana!", NamedTextColor.GRAY, TextDecoration.ITALIC));
                    for (Player p : Bukkit.getOnlinePlayers()) p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_BELL, 1f, 1f);
                    sender.sendMessage("quiz started");
                }
                case "piano" -> {
                    pianoBase = new Location(world(sender), Integer.parseInt(a[1]), Integer.parseInt(a[2]), Integer.parseInt(a[3]));
                    pianoCount = Math.min(NOTES.length, Integer.parseInt(a[4]));
                    keyMat = new Material[pianoCount][3];
                    for (int i = 0; i < pianoCount; i++) for (int dx = 0; dx < 3; dx++) {
                        Material m = pianoBase.clone().add(dx, 0, i).getBlock().getType();
                        keyMat[i][dx] = m == Material.SEA_LANTERN ? Material.WHITE_CONCRETE : m;
                    }
                    sender.sendMessage("piano " + pianoCount + " keys at " + a[1] + " " + a[2] + " " + a[3]);
                }
                case "key" -> { playKey(null, Integer.parseInt(a[1])); sender.sendMessage("key " + a[1]); }
                case "simon" -> {
                    simonPts = Integer.parseInt(a[1]);
                    simon = java.util.Arrays.stream(a[2].split(",")).mapToInt(Integer::parseInt).toArray();
                    simonProg.clear();
                    sender.sendMessage("simon " + simon.length + " notes");
                }
                case "simonend" -> { simon = null; simonProg.clear(); sender.sendMessage("simon closed"); }
                case "quizend" -> {
                    quizAnswer = null;
                    if ("quiz".equals(game)) game = null;
                    bar.name(grad("★ SUPER SHOW ★", 0xFF55FF, 0x55FFFF, true));
                    bar.progress(1f);
                    sender.sendMessage("quiz closed");
                }
                case "countdown" -> {
                    int n = Integer.parseInt(a[1]);
                    String text = a.length > 2 ? String.join(" ", java.util.Arrays.copyOfRange(a, 2, a.length)) : "¡YA!";
                    for (int i = n; i >= 0; i--) {
                        int v = i;
                        Bukkit.getScheduler().runTaskLater(this, () -> {
                            for (Player p : Bukkit.getOnlinePlayers()) {
                                p.showTitle(Title.title(v == 0 ? LEGACY.deserialize(text) : Component.text(String.valueOf(v), v <= 1 ? NamedTextColor.RED : v <= 2 ? NamedTextColor.GOLD : NamedTextColor.YELLOW, TextDecoration.BOLD),
                                    Component.empty(), Title.Times.times(ms(0), ms(900), ms(100))));
                                p.playSound(p.getLocation(), v == 0 ? Sound.ENTITY_PLAYER_LEVELUP : Sound.BLOCK_NOTE_BLOCK_PLING, 1f, v == 0 ? 1f : 0.8f + (n - v) * 0.15f);
                            }
                        }, (long) (n - i) * 20L);
                    }
                    sender.sendMessage("countdown " + n);
                }
                case "board" -> {
                    if (leaderboard != null) leaderboard.remove();
                    Location l = new Location(world(sender), Double.parseDouble(a[1]), Double.parseDouble(a[2]), Double.parseDouble(a[3]));
                    leaderboard = l.getWorld().spawn(l, TextDisplay.class, td -> {
                        td.setBillboard(Display.Billboard.CENTER);
                        td.setPersistent(false);
                        td.setBackgroundColor(Color.fromARGB(150, 20, 0, 40));
                        td.setTransformation(new Transformation(new Vector3f(), new AxisAngle4f(), new Vector3f(2.2f, 2.2f, 2.2f), new AxisAngle4f()));
                        td.setAlignment(TextDisplay.TextAlignment.LEFT);
                    });
                    sender.sendMessage("leaderboard placed");
                }
                case "stage" -> {
                    if (stage != null) stage.remove();
                    Location l = new Location(world(sender), Double.parseDouble(a[1]), Double.parseDouble(a[2]), Double.parseDouble(a[3]));
                    stage = l.getWorld().spawn(l, TextDisplay.class, td -> {
                        td.setBillboard(Display.Billboard.FIXED);
                        td.setPersistent(false);
                        td.setSeeThrough(false);
                        td.setDefaultBackground(false);
                        td.setBackgroundColor(Color.fromARGB(120, 30, 0, 60));
                        td.setBrightness(new Display.Brightness(15, 15));
                    });
                    showStart = System.currentTimeMillis();
                    sender.sendMessage("stage placed");
                }
                case "pet" -> {
                    String type = a[2].toUpperCase(Locale.ROOT);
                    for (Player p : targets(a[1])) {
                        org.bukkit.entity.LivingEntity old = pets.remove(p.getUniqueId());
                        if (old != null) old.remove();
                        if ("OFF".equals(type)) continue;
                        org.bukkit.entity.EntityType et = org.bukkit.entity.EntityType.valueOf(type);
                        Entity en = p.getWorld().spawnEntity(p.getLocation().add(0, 2, 0), et);
                        if (!(en instanceof org.bukkit.entity.LivingEntity le)) { en.remove(); continue; }
                        le.setAI(false);
                        le.setInvulnerable(true);
                        le.setSilent(true);
                        le.setGravity(false);
                        le.setPersistent(false);
                        le.setCollidable(false);
                        le.addScoreboardTag("ss_pet");
                        le.customName(Component.text("Mascota de " + p.getName(), slot(p).color()));
                        le.setCustomNameVisible(false);
                        if (le.getAttribute(org.bukkit.attribute.Attribute.SCALE) != null) le.getAttribute(org.bukkit.attribute.Attribute.SCALE).setBaseValue(a.length > 3 ? Double.parseDouble(a[3]) : 0.6);
                        pets.put(p.getUniqueId(), le);
                    }
                    sender.sendMessage("pet " + type + " -> " + a[1]);
                }
                case "pos" -> { positions.put(a[1], new Location(world(sender), Double.parseDouble(a[2]), Double.parseDouble(a[3]), Double.parseDouble(a[4]), a.length > 5 ? Float.parseFloat(a[5]) : 0f, 0f)); sender.sendMessage("pos " + a[1]); }
                case "tp" -> {
                    // tp everyone to pad1..padN in join order
                    int i = 1;
                    for (Player p : ranking().reversed()) {
                        Location l = positions.get(a[1] + i);
                        if (l != null) { p.teleport(l); burst(l.clone().add(0, 1, 0), slot(p).rgb(), 40); }
                        i++;
                    }
                    sender.sendMessage("tp " + a[1]);
                }
                case "podium" -> {
                    List<Player> rk = ranking();
                    for (int i = 0; i < rk.size() && i < 3; i++) {
                        Location l = positions.get("podium" + (i + 1));
                        if (l != null) rk.get(i).teleport(l);
                    }
                    if (!rk.isEmpty()) {
                        crowned = rk.get(0).getUniqueId();
                        ItemStack crown = new ItemStack(Material.GOLDEN_HELMET);
                        ItemMeta m = crown.getItemMeta();
                        m.displayName(Component.text("Corona del Campeón", NamedTextColor.GOLD, TextDecoration.BOLD).decoration(TextDecoration.ITALIC, false));
                        m.setEnchantmentGlintOverride(true);
                        crown.setItemMeta(m);
                        rk.get(0).getInventory().setHelmet(crown);
                        celebrate(rk.get(0), "♛ CAMPEÓN: " + rk.get(0).getName());
                        getLogger().info("SUPERSHOW CHAMPION " + rk.get(0).getName());
                    }
                    sender.sendMessage(status());
                }
                case "firework" -> { for (Player p : targets(a[1])) firework(p.getLocation(), slot(p).rgb()); sender.sendMessage("boom"); }
                case "launch" -> {
                    for (Player p : targets(a[1])) {
                        p.setVelocity(new Vector(0, a.length > 2 ? Double.parseDouble(a[2]) : 1.6, 0));
                        p.getWorld().spawnParticle(Particle.CLOUD, p.getLocation(), 30, 0.3, 0.1, 0.3, 0.1);
                        p.playSound(p.getLocation(), Sound.ENTITY_WIND_CHARGE_WIND_BURST, 1f, 1f);
                    }
                    sender.sendMessage("launched");
                }
                case "say" -> {
                    // Claude speaking with gradient: /ss say <text>
                    String text = String.join(" ", java.util.Arrays.copyOfRange(a, 1, a.length));
                    Bukkit.broadcast(Component.empty().append(Component.text("Claude", TextColor.color(0xD97757), TextDecoration.BOLD)).append(Component.text(" » ", NamedTextColor.DARK_GRAY)).append(LEGACY.deserialize(text)));
                    for (Player p : Bukkit.getOnlinePlayers()) p.playSound(p.getLocation(), Sound.BLOCK_NOTE_BLOCK_BIT, 0.6f, 1.6f);
                    sender.sendMessage("said");
                }
                default -> sender.sendMessage("SuperShow: status|expected|fx|points|reset|game|quiz|countdown|board|pos|tp|podium|firework|launch|say");
            }
        } catch (Exception ex) {
            sender.sendMessage("SuperShow error: " + ex.getClass().getSimpleName() + ": " + ex.getMessage());
        }
        return true;
    }

    private World world(CommandSender s) {
        return s instanceof Player p ? p.getWorld() : Bukkit.getWorlds().get(0);
    }

    private List<Player> targets(String who) {
        if ("all".equalsIgnoreCase(who) || "@a".equals(who)) return new ArrayList<>(Bukkit.getOnlinePlayers());
        Player p = Bukkit.getPlayerExact(who);
        return p == null ? List.of() : List.of(p);
    }

    private String status() {
        StringBuilder sb = new StringBuilder("SuperShow online=" + Bukkit.getOnlinePlayers().size() + "/" + expected + " game=" + game);
        for (Player p : ranking()) sb.append(" | ").append(p.getName()).append("[").append(slot(p).key()).append("]=").append(points.getOrDefault(p.getUniqueId(), 0)).append(" fx=").append(fx.get(p.getUniqueId()));
        return sb.toString();
    }

    // ================= helpers =================

    private static java.time.Duration ms(long m) {
        return java.time.Duration.ofMillis(m);
    }

    private static Component grad(String s, int from, int to, boolean bold) {
        Component c = Component.empty();
        int n = s.codePointCount(0, s.length());
        int i = 0;
        for (int off = 0; off < s.length(); ) {
            int cp = s.codePointAt(off);
            float f = n <= 1 ? 0 : i / (float) (n - 1);
            int r = (int) (((from >> 16) & 255) + (((to >> 16) & 255) - ((from >> 16) & 255)) * f);
            int g = (int) (((from >> 8) & 255) + (((to >> 8) & 255) - ((from >> 8) & 255)) * f);
            int b = (int) ((from & 255) + ((to & 255) - (from & 255)) * f);
            Component ch = Component.text(new String(Character.toChars(cp)), TextColor.color(r, g, b));
            if (bold) ch = ch.decorate(TextDecoration.BOLD);
            c = c.append(ch);
            off += Character.charCount(cp);
            i++;
        }
        return c;
    }

    private void burst(Location l, Color c, int count) {
        l.getWorld().spawnParticle(Particle.DUST, l, count, 0.6, 0.8, 0.6, 0, new Particle.DustOptions(c, 1.4f));
        l.getWorld().spawnParticle(Particle.FIREWORK, l, count / 3, 0.3, 0.3, 0.3, 0.15);
    }

    private void firework(Location l, Color c) {
        l.getWorld().spawn(l, Firework.class, fw -> {
            FireworkMeta m = fw.getFireworkMeta();
            m.addEffect(FireworkEffect.builder().with(FireworkEffect.Type.values()[(int) (Math.random() * 5)]).withColor(c, Color.WHITE).withFade(Color.fromRGB(255, 215, 0)).trail(true).flicker(true).build());
            m.setPower(1);
            fw.setFireworkMeta(m);
        });
    }
}
