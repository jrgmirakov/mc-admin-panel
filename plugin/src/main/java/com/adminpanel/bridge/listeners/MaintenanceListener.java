package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.MaintenanceMode;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.AsyncPlayerPreLoginEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.server.ServerListPingEvent;

public class MaintenanceListener implements Listener {

    private final MaintenanceMode maintenanceMode;

    public MaintenanceListener(MaintenanceMode maintenanceMode) {
        this.maintenanceMode = maintenanceMode;
    }

    @EventHandler(priority = EventPriority.LOW)
    public void onPreLogin(AsyncPlayerPreLoginEvent event) {
        if (!maintenanceMode.isEnabled()) return;
        if (maintenanceMode.bypasses(event.getUniqueId())) return;
        // The room needs a Player object to teleport into, which doesn't exist yet at this event -
        // only fall back to a hard kick if the maintenance world genuinely isn't set up at all.
        if (maintenanceMode.roomSpawn() == null) {
            event.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, maintenanceMode.kickMessage());
        }
    }

    @EventHandler(priority = EventPriority.HIGH)
    public void onJoin(PlayerJoinEvent event) {
        if (!maintenanceMode.isEnabled()) return;
        if (maintenanceMode.bypasses(event.getPlayer())) return;
        if (maintenanceMode.roomSpawn() == null) return; // already handled by the pre-login kick
        event.joinMessage(null);
        maintenanceMode.sendToRoom(event.getPlayer());
        event.getPlayer().sendMessage(Component.text(
                "Заходить пока нельзя — сервер на технических работах.", NamedTextColor.RED));
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        maintenanceMode.cleanupOnQuit(event.getPlayer());
    }

    @EventHandler
    public void onPing(ServerListPingEvent event) {
        if (!maintenanceMode.isEnabled()) return;
        event.motd(Component.text("⚠ ", NamedTextColor.RED).append(maintenanceMode.motdLine()));
    }
}
