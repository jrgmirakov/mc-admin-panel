package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.features.HeatmapTracker;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.Sync;
import io.javalin.Javalin;

public class HeatmapRoutes {

    private final AdminPanelBridge plugin;

    public HeatmapRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {
        app.get("/api/heatmap", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String typeParam = ctx.queryParam("type");
            String dimension = ctx.queryParam("dimension") != null ? ctx.queryParam("dimension") : "world";
            HeatmapTracker.Kind kind;
            try {
                kind = HeatmapTracker.Kind.valueOf(String.valueOf(typeParam).toUpperCase());
            } catch (Exception e) {
                kind = HeatmapTracker.Kind.DEATH;
            }
            return plugin.getHeatmapTracker().query(kind, dimension);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));
    }
}
