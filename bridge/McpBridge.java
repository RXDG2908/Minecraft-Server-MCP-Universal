package com.mcpserver.mcpbridge;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.World;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.command.RemoteConsoleCommandSender;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.structure.Structure;
import org.bukkit.util.BlockVector;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Companion plugin for minecraft-mcp-server. Console/RCON/op only.
 *   mcpbridge                                   -> "McpBridge ok <version> automation ..."
 *   mcpbridge reload                            -> reload mcp-automation.json
 *   mcpbridge exec <uuid>                       -> run plugins/McpBridge/queue/<uuid>.cmd as console (commands over the RCON size limit)
 *   mcpbridge structure-save <ns:name> x1 y1 z1 x2 y2 z2 [world] [entities]
 *   mcpbridge blocks x1 y1 z1 x2 y2 z2 [world]  -> compact dump: SIZE|sx,sy,sz  PAL|s0;s1;...  RLE|idx*count,...
 */
public final class McpBridge extends JavaPlugin {
    private static final int MAX_BLOCKS = 65536;
    private Automation automation;

    @Override
    public void onEnable() {
        automation = new Automation(this);
        automation.start();
        getLogger().info("McpBridge ready (" + automation.status() + ")");
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] a) {
        boolean trusted = sender instanceof ConsoleCommandSender || sender instanceof RemoteConsoleCommandSender || sender.isOp();
        if (!trusted) {
            sender.sendMessage("McpBridge: console/op only");
            return true;
        }
        if (a.length == 0) {
            sender.sendMessage("McpBridge ok " + version() + " " + automation.status());
            return true;
        }
        try {
            switch (a[0]) {
                case "reload" -> sender.sendMessage("McpBridge " + automation.reload());
                case "exec" -> exec(sender, a);
                case "structure-save" -> structureSave(sender, a);
                case "blocks" -> blocks(sender, a);
                default -> sender.sendMessage("McpBridge: unknown subcommand " + a[0]);
            }
        } catch (Exception e) {
            sender.sendMessage("McpBridge error: " + e.getClass().getSimpleName() + ": " + e.getMessage());
        }
        return true;
    }

    private void exec(CommandSender sender, String[] a) throws Exception {
        if (a.length < 2 || !a[1].matches("[0-9a-fA-F-]{36}")) throw new IllegalArgumentException("usage: mcpbridge exec <uuid>");
        java.io.File file = new java.io.File(new java.io.File(getDataFolder(), "queue"), a[1] + ".cmd");
        if (!file.isFile()) throw new IllegalArgumentException("no queued command " + a[1]);
        String command = java.nio.file.Files.readString(file.toPath(), java.nio.charset.StandardCharsets.UTF_8).trim();
        file.delete();
        if (command.startsWith("/")) command = command.substring(1);
        // Run as console: full permissions, and vanilla feedback is written to the log (the MCP reads it from there).
        boolean ok = Bukkit.dispatchCommand(Bukkit.getConsoleSender(), command);
        sender.sendMessage(ok ? "McpBridge exec ok" : "McpBridge exec failed");
    }

    @SuppressWarnings("deprecation")
    private String version() {
        return getDescription().getVersion();
    }

    private World world(String[] a, int index) {
        World w = a.length > index ? Bukkit.getWorld(a[index]) : Bukkit.getWorlds().get(0);
        if (w == null) throw new IllegalArgumentException("unknown world " + a[index]);
        return w;
    }

    private static int[] box(String[] a, int from) {
        int x1 = Integer.parseInt(a[from]), y1 = Integer.parseInt(a[from + 1]), z1 = Integer.parseInt(a[from + 2]);
        int x2 = Integer.parseInt(a[from + 3]), y2 = Integer.parseInt(a[from + 4]), z2 = Integer.parseInt(a[from + 5]);
        return new int[]{Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2), Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)};
    }

    private void structureSave(CommandSender sender, String[] a) throws Exception {
        String[] id = a[1].contains(":") ? a[1].split(":", 2) : new String[]{"mcp", a[1]};
        int[] b = box(a, 2);
        World w = world(a, 8);
        boolean entities = a.length > 9 && Boolean.parseBoolean(a[9]);
        Structure structure = Bukkit.getStructureManager().createStructure();
        structure.fill(new Location(w, b[0], b[1], b[2]), new BlockVector(b[3] - b[0] + 1, b[4] - b[1] + 1, b[5] - b[2] + 1), entities);
        NamespacedKey key = new NamespacedKey(id[0], id[1]);
        Bukkit.getStructureManager().saveStructure(key, structure);
        Bukkit.getStructureManager().registerStructure(key, structure);
        sender.sendMessage("Saved structure " + key + " size " + (b[3] - b[0] + 1) + "x" + (b[4] - b[1] + 1) + "x" + (b[5] - b[2] + 1));
    }

    private void blocks(CommandSender sender, String[] a) {
        int[] b = box(a, 1);
        World w = world(a, 7);
        int sx = b[3] - b[0] + 1, sy = b[4] - b[1] + 1, sz = b[5] - b[2] + 1;
        if ((long) sx * sy * sz > MAX_BLOCKS) throw new IllegalArgumentException("region too big (max " + MAX_BLOCKS + " blocks)");
        Map<String, Integer> palette = new HashMap<>();
        List<String> order = new ArrayList<>();
        StringBuilder rle = new StringBuilder();
        int last = -1, run = 0;
        // order: y (bottom-up), then z, then x
        for (int y = b[1]; y <= b[4]; y++) {
            for (int z = b[2]; z <= b[5]; z++) {
                for (int x = b[0]; x <= b[3]; x++) {
                    String state = w.getBlockAt(x, y, z).getBlockData().getAsString().replace("minecraft:", "");
                    Integer idx = palette.get(state);
                    if (idx == null) {
                        idx = order.size();
                        palette.put(state, idx);
                        order.add(state);
                    }
                    if (idx == last) {
                        run++;
                    } else {
                        if (last >= 0) rle.append(last).append('*').append(run).append(',');
                        last = idx;
                        run = 1;
                    }
                }
            }
        }
        if (last >= 0) rle.append(last).append('*').append(run);
        sender.sendMessage("SIZE|" + sx + "," + sy + "," + sz + "\nPAL|" + String.join(";", order) + "\nRLE|" + rle);
    }
}
