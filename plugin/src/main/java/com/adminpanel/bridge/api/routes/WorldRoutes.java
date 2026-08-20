package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.Sync;
import io.javalin.Javalin;
import org.bukkit.Bukkit;
import org.bukkit.Difficulty;
import org.bukkit.GameRule;
import org.bukkit.World;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class WorldRoutes {

    private final AdminPanelBridge plugin;

    public WorldRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {

        app.get("/api/worlds", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            List<Map<String, Object>> worlds = new ArrayList<>();
            for (World w : Bukkit.getWorlds()) {
                worlds.add(worldSummary(w));
            }
            return Json.toJson(worlds);
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.get("/api/worlds/{name}/gamerules", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            World w = Bukkit.getWorld(ctx.pathParam("name"));
            if (w == null) return Json.toJson(Map.of("error", "no-world"));
            Map<String, Object> rules = new LinkedHashMap<>();
            for (GameRule<?> rule : GameRule.values()) {
                try {
                    Object v = w.getGameRuleValue(rule);
                    rules.put(rule.getName(), v);
                } catch (IllegalArgumentException ignored) {
                    // paper-api can expose gamerule constants slightly ahead of what this server build registers
                }
            }
            return Json.toJson(rules);
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.post("/api/worlds/{name}/gamerule", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            World w = Bukkit.getWorld(ctx.pathParam("name"));
            Map<String, Object> body = Json.parseObject(ctx.body());
            if (w == null) return Map.of("ok", false, "error", "no-world");
            String ruleName = String.valueOf(body.get("rule"));
            String value = String.valueOf(body.get("value"));
            GameRule<?> rule = GameRule.getByName(ruleName);
            if (rule == null) return Map.of("ok", false, "error", "unknown-rule");
            boolean ok = applyGameRule(w, rule, value);
            return Map.of("ok", ok);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/worlds/{name}/time", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            World w = Bukkit.getWorld(ctx.pathParam("name"));
            Map<String, Object> body = Json.parseObject(ctx.body());
            if (w == null) return Map.of("ok", false, "error", "no-world");
            long time = body.get("time") instanceof Number n ? n.longValue() : switch (String.valueOf(body.get("preset"))) {
                case "day" -> 1000L;
                case "noon" -> 6000L;
                case "night" -> 13000L;
                case "midnight" -> 18000L;
                default -> w.getTime();
            };
            w.setTime(time);
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/worlds/{name}/weather", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            World w = Bukkit.getWorld(ctx.pathParam("name"));
            Map<String, Object> body = Json.parseObject(ctx.body());
            if (w == null) return Map.of("ok", false, "error", "no-world");
            if (body.get("storm") != null) w.setStorm(Boolean.TRUE.equals(body.get("storm")));
            if (body.get("thunder") != null) w.setThundering(Boolean.TRUE.equals(body.get("thunder")));
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/worlds/{name}/difficulty", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            World w = Bukkit.getWorld(ctx.pathParam("name"));
            Map<String, Object> body = Json.parseObject(ctx.body());
            if (w == null) return Map.of("ok", false, "error", "no-world");
            try {
                Difficulty d = Difficulty.valueOf(String.valueOf(body.get("value")).toUpperCase());
                w.setDifficulty(d);
                return Map.of("ok", true);
            } catch (IllegalArgumentException e) {
                return Map.of("ok", false, "error", "bad-difficulty");
            }
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/worlds/{name}/pvp", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            World w = Bukkit.getWorld(ctx.pathParam("name"));
            Map<String, Object> body = Json.parseObject(ctx.body());
            if (w == null) return Map.of("ok", false, "error", "no-world");
            w.setPVP(Boolean.TRUE.equals(body.get("enabled")));
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        // Browser equivalent of WorldEdit's "//set 0" (air) over a selection - lets an admin wipe a
        // griefed build without logging into the game. Runs synchronously on the main thread since
        // block edits aren't thread-safe, so the volume is hard-capped: a huge region would freeze
        // the server for everyone online for the duration of the edit.
        app.post("/api/worlds/{name}/clear-region", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            World w = Bukkit.getWorld(ctx.pathParam("name"));
            if (w == null) return Map.of("ok", false, "error", "no-world");
            Map<String, Object> body = Json.parseObject(ctx.body());
            int x1 = num(body.get("x1")), y1 = num(body.get("y1")), z1 = num(body.get("z1"));
            int x2 = num(body.get("x2")), y2 = num(body.get("y2")), z2 = num(body.get("z2"));

            int minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
            int minY = Math.max(w.getMinHeight(), Math.min(y1, y2));
            int maxY = Math.min(w.getMaxHeight() - 1, Math.max(y1, y2));
            int minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);

            long volume = (long) (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1);
            long cap = plugin.getConfig().getLong("world-editor.max-volume", 50000);
            if (volume > cap) {
                return Map.of("ok", false, "error", "volume-too-large", "volume", volume, "max", cap);
            }

            org.bukkit.Material fillWith = org.bukkit.Material.AIR;
            for (int x = minX; x <= maxX; x++) {
                for (int y = minY; y <= maxY; y++) {
                    for (int z = minZ; z <= maxZ; z++) {
                        w.getBlockAt(x, y, z).setType(fillWith, false);
                    }
                }
            }
            plugin.getLogger().warning("[WorldEditor] Region cleared in " + w.getName() + ": ("
                    + minX + "," + minY + "," + minZ + ") to (" + maxX + "," + maxY + "," + maxZ + "), " + volume + " blocks");
            return Map.of("ok", true, "volume", volume);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));
    }

    private int num(Object v) {
        return v instanceof Number n ? n.intValue() : 0;
    }

    private <T> boolean applyGameRule(World w, GameRule<T> rule, String rawValue) {
        Class<T> type = rule.getType();
        T typed;
        try {
            if (type == Boolean.class) {
                typed = type.cast(Boolean.parseBoolean(rawValue));
            } else if (type == Integer.class) {
                typed = type.cast(Integer.parseInt(rawValue));
            } else {
                typed = type.cast(rawValue);
            }
        } catch (NumberFormatException | ClassCastException e) {
            return false;
        }
        try {
            return w.setGameRule(rule, typed);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private Map<String, Object> worldSummary(World w) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", w.getName());
        m.put("environment", w.getEnvironment().name());
        m.put("difficulty", w.getDifficulty().name());
        m.put("time", w.getTime());
        m.put("storm", w.hasStorm());
        m.put("thundering", w.isThundering());
        m.put("pvp", w.getPVP());
        m.put("players", w.getPlayers().size());
        m.put("loadedChunks", w.getLoadedChunks().length);
        return m;
    }
}
