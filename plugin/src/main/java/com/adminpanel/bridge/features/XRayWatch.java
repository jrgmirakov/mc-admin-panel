package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.ws.WsHub;
import org.bukkit.GameMode;
import org.bukkit.Material;
import org.bukkit.entity.Player;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Alert-only heuristic: real X-ray users strip-mine diamond ore far faster than chance/vanilla
 * cave exploration allows, because they only dig toward ore they can already see through stone.
 * This just counts diamond breaks in a rolling time window per player - it deliberately does NOT
 * auto-punish (a natural diamond vein, /gamemode swap by an op, or WorldEdit clearing terrain
 * could all trigger it), it just tells an admin to go check the death/build logs for that player.
 */
public class XRayWatch {

    private final Map<UUID, Deque<Long>> diamondBreaks = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastAlertAt = new ConcurrentHashMap<>();

    private final AdminPanelBridge plugin;

    public XRayWatch(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    private boolean enabled() {
        return plugin.getConfig().getBoolean("xray-watch.enabled", true);
    }

    public void onBlockBreak(Player player, Material type) {
        if (!enabled()) return;
        if (type != Material.DIAMOND_ORE && type != Material.DEEPSLATE_DIAMOND_ORE) return;
        if (player.getGameMode() == GameMode.CREATIVE) return;

        UUID id = player.getUniqueId();
        long now = System.currentTimeMillis();
        long windowMs = plugin.getConfig().getLong("xray-watch.window-minutes", 5) * 60_000L;

        Deque<Long> times = diamondBreaks.computeIfAbsent(id, k -> new ArrayDeque<>());
        synchronized (times) {
            times.addLast(now);
            while (!times.isEmpty() && now - times.peekFirst() > windowMs) times.pollFirst();

            int threshold = plugin.getConfig().getInt("xray-watch.threshold", 12);
            if (times.size() < threshold) return;

            // Once flagged, don't spam an alert on every single subsequent block - re-alert at
            // most once per window so an admin isn't flooded while the player keeps digging.
            Long last = lastAlertAt.get(id);
            if (last != null && now - last < windowMs) return;
            lastAlertAt.put(id, now);
        }

        String detail = String.format(
                "%d алмазной руды за %d мин (подозрение на X-Ray)",
                times.size(), windowMs / 60_000L
        );
        plugin.getLogger().warning("[XRayWatch] " + player.getName() + " -> " + detail);

        WsHub hub = plugin.getWsHub();
        if (hub != null) {
            hub.broadcastAlert("xray", Map.of(
                    "player", player.getName(),
                    "detail", detail,
                    "count", times.size()
            ));
        }
    }

    public void clear(Player player) {
        diamondBreaks.remove(player.getUniqueId());
        lastAlertAt.remove(player.getUniqueId());
    }
}
