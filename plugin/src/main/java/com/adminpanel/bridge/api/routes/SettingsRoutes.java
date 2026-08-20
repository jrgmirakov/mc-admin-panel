package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.Sync;
import io.javalin.Javalin;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public class SettingsRoutes {

    private static final Path SERVER_PROPERTIES = Path.of("server.properties");

    private final AdminPanelBridge plugin;

    public SettingsRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {

        app.get("/api/settings", ctx -> ctx.future(() -> Sync.run(plugin, () -> Json.toJson(Map.of(
                "healthDisplay", plugin.getHealthDisplay().isEnabled(),
                "serverProperties", readProperties()
        ))).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.post("/api/settings/health-display", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            boolean enabled = Boolean.TRUE.equals(body.get("enabled"));
            plugin.getHealthDisplay().setEnabled(enabled);
            return Map.of("ok", true, "enabled", enabled);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/settings/server-properties", ctx -> ctx.future(() -> Sync.run(plugin, this::readProperties)
                .thenAccept(props -> ctx.result(Json.toJson(props)).contentType("application/json"))));

        app.post("/api/settings/server-properties", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> updates = Json.parseObject(ctx.body());
            int changed = writeProperties(updates);
            return Map.of("ok", true, "changed", changed, "requiresRestart", changed > 0);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/settings/broadcast", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            String message = String.valueOf(body.getOrDefault("message", ""));
            if (message.isBlank()) return Map.of("ok", false, "error", "empty-message");
            Bukkit.broadcast(Component.text(message));
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/settings/ai-moderation", ctx -> ctx.future(() -> Sync.run(plugin, () -> Map.of(
                "enabled", plugin.getConfig().getBoolean("ai-moderation.enabled", false),
                "action", plugin.getConfig().getString("ai-moderation.action", "mute"),
                "hasApiKey", !plugin.getConfig().getString("ai-moderation.groq-api-key", "").isBlank()
        )).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/settings/ai-moderation", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            plugin.getConfig().set("ai-moderation.enabled", Boolean.TRUE.equals(body.get("enabled")));
            if (body.get("action") instanceof String action) plugin.getConfig().set("ai-moderation.action", action);
            if (body.get("groqApiKey") instanceof String key && !key.isBlank()) {
                plugin.getConfig().set("ai-moderation.groq-api-key", key);
            }
            plugin.saveConfig();
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/ddos/config", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            boolean enabled = Boolean.TRUE.equals(body.get("enabled"));
            int maxJoins = body.get("maxJoinsPerIpPerMinute") instanceof Number n ? n.intValue() : 6;
            plugin.getDdosProtection().applyConfig(enabled, maxJoins);
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/settings/maintenance", ctx -> ctx.future(() -> Sync.run(plugin, () -> Map.of(
                "enabled", plugin.getMaintenanceMode().isEnabled(),
                "voiceEnabled", plugin.getMaintenanceMode().isVoiceEnabled(),
                "roomReady", plugin.getMaintenanceMode().roomSpawn() != null
        )).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/settings/maintenance", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            boolean enabled = Boolean.TRUE.equals(body.get("enabled"));
            plugin.getMaintenanceMode().setEnabled(enabled);
            if (body.get("voiceEnabled") != null) {
                plugin.getMaintenanceMode().setVoiceEnabled(Boolean.TRUE.equals(body.get("voiceEnabled")));
            }
            return Map.of("ok", true, "enabled", enabled, "voiceEnabled", plugin.getMaintenanceMode().isVoiceEnabled());
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/settings/xray-watch", ctx -> ctx.future(() -> Sync.run(plugin, () -> Map.of(
                "enabled", plugin.getConfig().getBoolean("xray-watch.enabled", true),
                "windowMinutes", plugin.getConfig().getInt("xray-watch.window-minutes", 5),
                "threshold", plugin.getConfig().getInt("xray-watch.threshold", 12)
        )).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/settings/xray-watch", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            plugin.getConfig().set("xray-watch.enabled", Boolean.TRUE.equals(body.get("enabled")));
            if (body.get("windowMinutes") instanceof Number n) plugin.getConfig().set("xray-watch.window-minutes", n.intValue());
            if (body.get("threshold") instanceof Number n) plugin.getConfig().set("xray-watch.threshold", n.intValue());
            plugin.saveConfig();
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/settings/telegram", ctx -> ctx.future(() -> Sync.run(plugin, () -> Map.of(
                "hasBotToken", !plugin.getConfig().getString("telegram.bot-token", "").isBlank(),
                "chatId", plugin.getConfig().getString("telegram.chat-id", "")
        )).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/settings/telegram", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            if (body.get("botToken") instanceof String token && !token.isBlank()) {
                plugin.getConfig().set("telegram.bot-token", token);
            }
            if (body.get("chatId") instanceof String chatId) {
                plugin.getConfig().set("telegram.chat-id", chatId);
            }
            plugin.saveConfig();
            if (Boolean.TRUE.equals(body.get("test"))) {
                plugin.getTelegramNotifier().send("✔ Nova Panel: тестовое уведомление. Telegram-алерты настроены верно.");
            }
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/settings/dupe-watch", ctx -> ctx.future(() -> Sync.run(plugin, () -> Map.of(
                "enabled", plugin.getConfig().getBoolean("dupe-watch.enabled", true),
                "windowMinutes", plugin.getConfig().getInt("dupe-watch.window-minutes", 10),
                "balanceMultiplier", plugin.getConfig().getDouble("dupe-watch.balance-multiplier", 20),
                "diamondBlockJump", plugin.getConfig().getInt("dupe-watch.diamond-block-jump", 64),
                "frozenPlayers", plugin.getDupeWatch().frozenPlayers().stream()
                        .map(id -> Bukkit.getOfflinePlayer(id).getName())
                        .toList()
        )).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/settings/dupe-watch", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            plugin.getConfig().set("dupe-watch.enabled", Boolean.TRUE.equals(body.get("enabled")));
            if (body.get("windowMinutes") instanceof Number n) plugin.getConfig().set("dupe-watch.window-minutes", n.intValue());
            if (body.get("balanceMultiplier") instanceof Number n) plugin.getConfig().set("dupe-watch.balance-multiplier", n.doubleValue());
            if (body.get("diamondBlockJump") instanceof Number n) plugin.getConfig().set("dupe-watch.diamond-block-jump", n.intValue());
            plugin.saveConfig();
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/dupe-watch/unfreeze", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            String name = String.valueOf(body.get("player"));
            org.bukkit.OfflinePlayer target = Bukkit.getOfflinePlayerIfCached(name);
            if (target == null) {
                for (UUID id : plugin.getDupeWatch().frozenPlayers()) {
                    if (name.equalsIgnoreCase(Bukkit.getOfflinePlayer(id).getName())) {
                        plugin.getDupeWatch().unfreeze(id);
                        return Map.of("ok", true);
                    }
                }
                return Map.of("ok", false, "error", "not-found");
            }
            plugin.getDupeWatch().unfreeze(target.getUniqueId());
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));
    }

    // Never hand these to the browser in plaintext - a moderator with only the "settings" section
    // shouldn't be able to read RCON/management-server credentials off the panel.
    private static final java.util.Set<String> SECRET_KEYS = java.util.Set.of(
            "rcon.password", "management-server-secret"
    );

    private Map<String, String> readProperties() {
        Map<String, String> map = new LinkedHashMap<>();
        if (!Files.exists(SERVER_PROPERTIES)) return map;
        try {
            for (String line : Files.readAllLines(SERVER_PROPERTIES, StandardCharsets.UTF_8)) {
                String trimmed = line.trim();
                if (trimmed.isEmpty() || trimmed.startsWith("#")) continue;
                int eq = trimmed.indexOf('=');
                if (eq < 0) continue;
                String key = trimmed.substring(0, eq);
                String value = trimmed.substring(eq + 1);
                if (SECRET_KEYS.contains(key)) {
                    value = value.isEmpty() ? "" : "********";
                }
                map.put(key, value);
            }
        } catch (IOException e) {
            plugin.getLogger().warning("Failed to read server.properties: " + e);
        }
        return map;
    }

    /** Only rewrites keys that already exist in the file, to avoid injecting arbitrary/unknown properties. */
    private int writeProperties(Map<String, Object> updates) {
        if (updates.isEmpty() || !Files.exists(SERVER_PROPERTIES)) return 0;
        try {
            List<String> lines = Files.readAllLines(SERVER_PROPERTIES, StandardCharsets.UTF_8);
            int changed = 0;
            for (int i = 0; i < lines.size(); i++) {
                String line = lines.get(i);
                String trimmed = line.trim();
                if (trimmed.isEmpty() || trimmed.startsWith("#")) continue;
                int eq = trimmed.indexOf('=');
                if (eq < 0) continue;
                String key = trimmed.substring(0, eq);
                if (updates.containsKey(key)) {
                    lines.set(i, key + "=" + String.valueOf(updates.get(key)));
                    changed++;
                }
            }
            if (changed > 0) {
                Files.write(SERVER_PROPERTIES, lines, StandardCharsets.UTF_8);
            }
            return changed;
        } catch (IOException e) {
            plugin.getLogger().warning("Failed to write server.properties: " + e);
            return 0;
        }
    }
}
