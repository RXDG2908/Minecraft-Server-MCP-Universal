package com.mcpserver.modelcommands;

import kr.toxicity.model.api.BetterModel;
import kr.toxicity.model.api.animation.AnimationIterator;
import kr.toxicity.model.api.animation.AnimationModifier;
import kr.toxicity.model.api.bukkit.platform.BukkitAdapter;
import kr.toxicity.model.api.data.renderer.ModelRenderer;
import kr.toxicity.model.api.tracker.EntityTracker;
import kr.toxicity.model.api.tracker.EntityTrackerRegistry;
import kr.toxicity.model.api.tracker.ModelScaler;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Entity;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * Console-friendly BetterModel commands, so show scripts (RCON) can use custom models:
 *   /mcpmodel attach <model> <uuid|selector> [scale]
 *   /mcpmodel anim <uuid|selector> <animation> [once|loop|hold] [speed]
 *   /mcpmodel stop <uuid|selector> <animation>
 *   /mcpmodel remove <uuid|selector>
 *   /mcpmodel list
 * Every result is also logged as "MCPMODEL ..." so a script can read it from latest.log.
 */
public final class ModelCommands extends JavaPlugin {

    @Override
    public void onEnable() {
        getLogger().info("ModelCommands ready: " + BetterModel.models().size() + " BetterModel models");
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] a) {
        if (a.length == 0) return usage(sender);
        try {
            switch (a[0].toLowerCase()) {
                case "list" -> {
                    String names = BetterModel.models().stream().map(ModelRenderer::name).sorted().collect(Collectors.joining(", "));
                    return reply(sender, "models: " + names);
                }
                case "attach" -> {
                    if (a.length < 3) return usage(sender);
                    ModelRenderer renderer = BetterModel.modelOrNull(a[1]);
                    if (renderer == null) return reply(sender, "ERROR unknown model " + a[1]);
                    float scale = a.length > 3 ? Float.parseFloat(a[3]) : 1f;
                    int n = 0;
                    for (Entity e : targets(sender, a[2])) {
                        EntityTracker t = renderer.getOrCreate(BukkitAdapter.adapt(e));
                        // scale on top of the entity's own scale attribute
                        t.scaler(ModelScaler.composite(ModelScaler.entity(), ModelScaler.value(scale)));
                        n++;
                    }
                    return reply(sender, "attached " + a[1] + " x" + scale + " to " + n + " entities");
                }
                case "anim" -> {
                    if (a.length < 3) return usage(sender);
                    AnimationIterator.Type type = switch (a.length > 3 ? a[3].toLowerCase() : "once") {
                        case "loop" -> AnimationIterator.Type.LOOP;
                        case "hold" -> AnimationIterator.Type.HOLD_ON_LAST;
                        default -> AnimationIterator.Type.PLAY_ONCE;
                    };
                    float speed = a.length > 4 ? Float.parseFloat(a[4]) : 1f;
                    AnimationModifier mod = AnimationModifier.builder().type(type).speed(speed).build();
                    int n = 0;
                    for (EntityTracker t : trackers(sender, a[1])) if (t.animate(a[2], mod)) n++;
                    return reply(sender, "anim " + a[2] + " on " + n + " models");
                }
                case "stop" -> {
                    if (a.length < 3) return usage(sender);
                    int n = 0;
                    for (EntityTracker t : trackers(sender, a[1])) if (t.stopAnimation(a[2])) n++;
                    return reply(sender, "stopped " + a[2] + " on " + n + " models");
                }
                case "remove" -> {
                    if (a.length < 2) return usage(sender);
                    int n = 0;
                    for (Entity e : targets(sender, a[1])) {
                        EntityTrackerRegistry r = BetterModel.registryOrNull(e.getUniqueId());
                        if (r != null && r.close()) n++;
                    }
                    return reply(sender, "removed models from " + n + " entities");
                }
                default -> { return usage(sender); }
            }
        } catch (Exception ex) {
            return reply(sender, "ERROR " + ex.getClass().getSimpleName() + ": " + ex.getMessage());
        }
    }

    private List<Entity> targets(CommandSender sender, String arg) {
        try {
            Entity e = Bukkit.getEntity(UUID.fromString(arg));
            return e == null ? List.of() : List.of(e);
        } catch (IllegalArgumentException notUuid) {
            return Bukkit.selectEntities(sender, arg);
        }
    }

    private List<EntityTracker> trackers(CommandSender sender, String arg) {
        List<EntityTracker> out = new ArrayList<>();
        for (Entity e : targets(sender, arg)) {
            EntityTrackerRegistry r = BetterModel.registryOrNull(e.getUniqueId());
            if (r != null) out.addAll(r.trackers());
        }
        return out;
    }

    private boolean usage(CommandSender sender) {
        return reply(sender, "usage: /mcpmodel attach <model> <uuid|selector> [scale] | anim <target> <animation> [once|loop|hold] [speed] | stop <target> <animation> | remove <target> | list");
    }

    private boolean reply(CommandSender sender, String msg) {
        sender.sendMessage("[mcpmodel] " + msg);
        getLogger().info("MCPMODEL " + msg);
        return true;
    }
}
