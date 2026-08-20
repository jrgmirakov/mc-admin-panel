package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.AntiCheat;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.player.PlayerMoveEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.player.PlayerTeleportEvent;
import org.bukkit.event.player.PlayerVelocityEvent;

public class AntiCheatListener implements Listener {

    private final AntiCheat antiCheat;

    public AntiCheatListener(AntiCheat antiCheat) {
        this.antiCheat = antiCheat;
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onMove(PlayerMoveEvent event) {
        if (event.getTo() == null) return;
        antiCheat.onMove(event.getPlayer(), event.getTo());
    }

    @EventHandler
    public void onTeleport(PlayerTeleportEvent event) {
        antiCheat.noteTeleport(event.getPlayer());
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onAttack(EntityDamageByEntityEvent event) {
        if (event.getDamager() instanceof Player attacker) {
            antiCheat.onAttack(attacker, event.getEntity());
        }
    }

    @EventHandler
    public void onDamage(EntityDamageEvent event) {
        if (event.getEntity() instanceof Player p) antiCheat.noteDamaged(p);
    }

    // Fires for any server-driven velocity change: wind charge knockback, explosions, knockback
    // enchant, pistons, slime blocks, riptide. Wind charges in particular often knock a player
    // back without dealing any damage, so onDamage() above never fires for them - this is the
    // only reliable signal.
    @EventHandler
    public void onVelocity(PlayerVelocityEvent event) {
        antiCheat.noteKnockback(event.getPlayer());
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        antiCheat.clear(event.getPlayer());
    }
}
