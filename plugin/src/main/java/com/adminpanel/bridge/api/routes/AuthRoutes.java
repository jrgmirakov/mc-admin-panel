package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.TokenManager;
import io.javalin.Javalin;
import io.javalin.http.HttpStatus;

import java.util.Map;

public class AuthRoutes {

    private final AdminPanelBridge plugin;

    public AuthRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {
        app.post("/api/auth/exchange-launch-token", ctx -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            String token = String.valueOf(body.get("token"));
            TokenManager.LaunchToken lt = plugin.getTokenManager().consumeLaunchToken(token);
            if (lt == null) {
                ctx.status(HttpStatus.NOT_FOUND).result(Json.toJson(Map.of("valid", false))).contentType("application/json");
                return;
            }
            ctx.result(Json.toJson(Map.of(
                    "valid", true,
                    "uuid", lt.playerUuid().toString(),
                    "name", lt.playerName()
            ))).contentType("application/json");
        });
    }
}
