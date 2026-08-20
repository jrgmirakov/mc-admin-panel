package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import org.bukkit.Location;

import java.io.IOException;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Coarse per-chunk-cell counters for "where do deaths/builds/TNT happen" - deliberately NOT
 * per-block (a busy survival server would place millions of blocks; per-block storage would grow
 * without bound). Bucketed into 16x16 grid cells (one Minecraft chunk), which is precise enough
 * to show hot zones on the existing 2D map without needing a real database table. Persisted to a
 * small JSON file on an interval and on shutdown so history survives a restart.
 */
public class HeatmapTracker {

    public enum Kind { DEATH, BUILD, TNT }

    private static final int CELL_SIZE = 16;

    // key: "<kind>|<dimension>|<cellX>|<cellZ>"
    private final Map<String, AtomicInteger> counts = new ConcurrentHashMap<>();

    private final AdminPanelBridge plugin;
    private final Path storeFile;

    public HeatmapTracker(AdminPanelBridge plugin) {
        this.plugin = plugin;
        this.storeFile = plugin.getDataFolder().toPath().resolve("heatmap.json");
    }

    public void start() {
        load();
        org.bukkit.Bukkit.getScheduler().runTaskTimerAsynchronously(plugin, this::save, 20L * 60 * 5, 20L * 60 * 5);
    }

    public void shutdown() {
        save();
    }

    public void record(Kind kind, Location loc) {
        if (loc.getWorld() == null) return;
        int cellX = Math.floorDiv(loc.getBlockX(), CELL_SIZE);
        int cellZ = Math.floorDiv(loc.getBlockZ(), CELL_SIZE);
        String key = kind.name() + "|" + loc.getWorld().getName() + "|" + cellX + "|" + cellZ;
        counts.computeIfAbsent(key, k -> new AtomicInteger()).incrementAndGet();
    }

    public List<Map<String, Object>> query(Kind kind, String dimension) {
        String prefix = kind.name() + "|" + dimension + "|";
        return counts.entrySet().stream()
                .filter(e -> e.getKey().startsWith(prefix))
                .map(e -> {
                    String[] parts = e.getKey().split("\\|");
                    int cellX = Integer.parseInt(parts[2]);
                    int cellZ = Integer.parseInt(parts[3]);
                    return Map.<String, Object>of(
                            "x", cellX * CELL_SIZE + CELL_SIZE / 2,
                            "z", cellZ * CELL_SIZE + CELL_SIZE / 2,
                            "count", e.getValue().get()
                    );
                })
                .toList();
    }

    private void save() {
        try {
            Files.createDirectories(storeFile.getParent());
            StringBuilder json = new StringBuilder("{");
            boolean first = true;
            for (Map.Entry<String, AtomicInteger> e : counts.entrySet()) {
                if (!first) json.append(',');
                first = false;
                json.append('"').append(e.getKey().replace("\"", "")).append("\":").append(e.getValue().get());
            }
            json.append('}');
            try (Writer w = Files.newBufferedWriter(storeFile, StandardCharsets.UTF_8)) {
                w.write(json.toString());
            }
        } catch (IOException e) {
            plugin.getLogger().warning("[HeatmapTracker] failed to save: " + e.getMessage());
        }
    }

    private void load() {
        if (!Files.exists(storeFile)) return;
        try {
            String content = Files.readString(storeFile, StandardCharsets.UTF_8).trim();
            if (content.length() < 2) return;
            content = content.substring(1, content.length() - 1);
            if (content.isBlank()) return;
            for (String entry : content.split(",")) {
                int colon = entry.lastIndexOf(':');
                if (colon < 0) continue;
                String key = entry.substring(0, colon).trim().replaceAll("^\"|\"$", "");
                int value = Integer.parseInt(entry.substring(colon + 1).trim());
                counts.put(key, new AtomicInteger(value));
            }
        } catch (Exception e) {
            plugin.getLogger().warning("[HeatmapTracker] failed to load, starting fresh: " + e.getMessage());
        }
    }
}
