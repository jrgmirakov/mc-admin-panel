package com.adminpanel.bridge.api;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.api.routes.AuthRoutes;
import com.adminpanel.bridge.api.routes.ConsoleRoutes;
import com.adminpanel.bridge.api.routes.HeatmapRoutes;
import com.adminpanel.bridge.api.routes.PlayerRoutes;
import com.adminpanel.bridge.api.routes.PluginRoutes;
import com.adminpanel.bridge.api.routes.ServerRoutes;
import com.adminpanel.bridge.api.routes.SettingsRoutes;
import com.adminpanel.bridge.api.routes.WorldRoutes;
import io.javalin.Javalin;
import io.javalin.http.HttpStatus;

public class ApiServer {

    private final AdminPanelBridge plugin;
    private Javalin app;

    public ApiServer(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void start() {
        String host = plugin.getConfig().getString("api.host", "127.0.0.1");
        int port = plugin.getConfig().getInt("api.port", 8081);

        app = Javalin.create(cfg -> {
            cfg.showJavalinBanner = false;
            cfg.jetty.defaultHost = host;
        });

        app.before(ctx -> {
            if (ctx.path().equals("/api/health")) return;
            String header = ctx.header("Authorization");
            String token = header != null && header.startsWith("Bearer ") ? header.substring(7) : null;
            if (!plugin.getTokenManager().isValidApiToken(token)) {
                ctx.status(HttpStatus.UNAUTHORIZED).result("{\"error\":\"unauthorized\"}").contentType("application/json");
                ctx.skipRemainingHandlers();
            }
        });

        app.get("/api/health", ctx -> ctx.result("{\"ok\":true}").contentType("application/json"));

        app.exception(Exception.class, (e, ctx) -> {
            plugin.getLogger().warning("API error on " + ctx.method() + " " + ctx.path() + ": " + e);
            e.printStackTrace();
            ctx.status(500)
                    .result(com.adminpanel.bridge.util.Json.toJson(java.util.Map.of("error", "internal-error", "detail", String.valueOf(e.getMessage()))))
                    .contentType("application/json");
        });

        new AuthRoutes(plugin).register(app);
        new PlayerRoutes(plugin).register(app);
        new WorldRoutes(plugin).register(app);
        new ConsoleRoutes(plugin).register(app);
        new PluginRoutes(plugin).register(app);
        new SettingsRoutes(plugin).register(app);
        new ServerRoutes(plugin).register(app);
        new HeatmapRoutes(plugin).register(app);

        app.ws("/ws/live", ws -> {
            ws.onConnect(ctx -> {
                String token = ctx.queryParam("token");
                if (!plugin.getTokenManager().isValidApiToken(token)) {
                    ctx.closeSession();
                    return;
                }
                plugin.getWsHub().register(ctx);
            });
            ws.onClose(ctx -> plugin.getWsHub().unregister(ctx));
        });

        app.start(host, port);
    }

    public void stop() {
        if (app != null) app.stop();
    }
}
