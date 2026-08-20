package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.MaintenanceMode;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.PlayerMoveEvent;

/**
 * Keeps the maintenance-mode hub safe and untouched: nobody can break or place blocks there
 * (it's a shared waiting room, not something to build in), nobody takes fall damage, and anyone
 * who somehow ends up below the build area gets teleported straight back to the hub spawn
 * instead of falling forever.
 */
public class HubSafetyListener implements Listener {

    private static final int VOID_CATCH_Y = 150;

    private boolean inRoom(org.bukkit.World world) {
        return world != null && world.getName().equals(MaintenanceMode.ROOM_WORLD);
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onBreak(BlockBreakEvent event) {
        if (!inRoom(event.getBlock().getWorld())) return;
        if (event.getPlayer().isOp()) return;
        event.setCancelled(true);
    }

    @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true)
    public void onPlace(BlockPlaceEvent event) {
        if (!inRoom(event.getBlock().getWorld())) return;
        if (event.getPlayer().isOp()) return;
        event.setCancelled(true);
    }

    @EventHandler
    public void onDamage(EntityDamageEvent event) {
        if (!(event.getEntity() instanceof Player player)) return;
        if (!inRoom(player.getWorld())) return;
        if (event.getCause() == EntityDamageEvent.DamageCause.FALL) {
            event.setCancelled(true);
        }
    }

    @EventHandler
    public void onMove(PlayerMoveEvent event) {
        Player player = event.getPlayer();
        if (!inRoom(player.getWorld())) return;
        if (player.getLocation().getY() >= VOID_CATCH_Y) return;

        var maintenanceMode = com.adminpanel.bridge.AdminPanelBridge.get().getMaintenanceMode();
        var home = maintenanceMode.roomSpawn();
        if (home == null) return;
        player.setFallDistance(0f);
        player.teleport(home);
        player.sendMessage(Component.text("Ты провалился за пределы карты — вернул тебя в холл.",
                NamedTextColor.GRAY));
    }
}
