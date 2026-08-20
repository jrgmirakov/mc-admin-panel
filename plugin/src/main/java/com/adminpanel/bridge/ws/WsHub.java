package com.adminpanel.bridge.ws;

import com.adminpanel.bridge.AdminPanelBridge;
import io.javalin.websocket.WsContext;
import org.bukkit.Bukkit;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryMXBean;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Fan-out hub for the /ws/live endpoint: console lines, TPS/memory ticks, player join/quit events.
 * All subscribers get everything; the frontend filters by "type" client-side.
 * Keyed by object identity (WsContext doesn't need a stable id from us - each connection gets its own instance).
 */
public class WsHub {

    private final Set<WsContext> sessions = ConcurrentHashMap.newKeySet();
    private final MemoryMXBean memoryBean = ManagementFactory.getMemoryMXBean();

    public void register(WsContext ctx) {
        sessions.add(ctx);
    }

    public void unregister(WsContext ctx) {
        sessions.remove(ctx);
    }

    public void broadcastConsoleLine(String line) {
        broadcast(Map.of("type", "console", "line", line));
    }

    public void broadcastPlayerEvent(String event, String playerName) {
        broadcast(Map.of("type", "player-event", "event", event, "player", playerName, "onlineCount", Bukkit.getOnlinePlayers().size()));
    }

    public void broadcastAlert(String source, Map<String, Object> details) {
        java.util.Map<String, Object> payload = new java.util.HashMap<>(details);
        payload.put("type", "alert");
        payload.put("source", source);
        payload.put("at", System.currentTimeMillis());
        broadcast(payload);
    }

    public void broadcastStats() {
        double[] tps = Bukkit.getTPS();
        long usedMb = memoryBean.getHeapMemoryUsage().getUsed() / (1024 * 1024);
        long maxMb = memoryBean.getHeapMemoryUsage().getMax() / (1024 * 1024);
        broadcast(Map.of(
                "type", "stats",
                "tps1m", round(tps[0]),
                "tps5m", round(tps[1]),
                "tps15m", round(tps[2]),
                "memUsedMb", usedMb,
                "memMaxMb", maxMb,
                "online", Bukkit.getOnlinePlayers().size(),
                "maxPlayers", Bukkit.getMaxPlayers(),
                "uptimeMs", java.lang.management.ManagementFactory.getRuntimeMXBean().getUptime()
        ));
    }

    private double round(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    private void broadcast(Map<String, Object> payload) {
        if (sessions.isEmpty()) return;
        String json = AdminPanelBridge.get() == null ? "{}" : com.adminpanel.bridge.util.Json.toJson(payload);
        for (WsContext ctx : sessions) {
            try {
                ctx.send(json);
            } catch (Exception ignored) {
            }
        }
    }
}
