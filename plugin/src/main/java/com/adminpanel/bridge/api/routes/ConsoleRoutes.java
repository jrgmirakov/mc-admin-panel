package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.Sync;
import io.javalin.Javalin;
import org.bukkit.Bukkit;

import java.lang.management.ManagementFactory;
import java.util.Map;

public class ConsoleRoutes {

    private final AdminPanelBridge plugin;

    public ConsoleRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {

        app.get("/api/console/history", ctx ->
                ctx.result(Json.toJson(Map.of("lines", historyLines()))).contentType("application/json"));

        app.post("/api/console/dispatch", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            String command = String.valueOf(body.get("command"));
            boolean ok = Bukkit.dispatchCommand(Bukkit.getConsoleSender(), command);
            return Map.of("ok", ok);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/stats", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            double[] tps = Bukkit.getTPS();
            long uptimeMs = ManagementFactory.getRuntimeMXBean().getUptime();
            Runtime rt = Runtime.getRuntime();
            return Map.of(
                    "tps1m", Math.round(tps[0] * 100.0) / 100.0,
                    "tps5m", Math.round(tps[1] * 100.0) / 100.0,
                    "tps15m", Math.round(tps[2] * 100.0) / 100.0,
                    "memUsedMb", (rt.totalMemory() - rt.freeMemory()) / (1024 * 1024),
                    "memMaxMb", rt.maxMemory() / (1024 * 1024),
                    "online", Bukkit.getOnlinePlayers().size(),
                    "maxPlayers", Bukkit.getMaxPlayers(),
                    "uptimeMs", uptimeMs,
                    "version", Bukkit.getVersion(),
                    "bukkitVersion", Bukkit.getBukkitVersion()
            );
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));
    }

    private Object historyLines() {
        return plugin.getConsoleCaptureSnapshot();
    }
}
