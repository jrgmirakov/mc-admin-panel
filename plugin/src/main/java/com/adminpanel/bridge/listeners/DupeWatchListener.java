package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.DupeWatch;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.player.PlayerCommandPreprocessEvent;
import org.bukkit.event.player.PlayerDropItemEvent;
import org.bukkit.event.player.PlayerQuitEvent;

/** While a player is frozen by DupeWatch, block anything that could move items/currency around. */
public class DupeWatchListener implements Listener {

    private final DupeWatch dupeWatch;

    public DupeWatchListener(DupeWatch dupeWatch) {
        this.dupeWatch = dupeWatch;
    }

    @EventHandler
    public void onBreak(BlockBreakEvent event) {
        if (dupeWatch.isFrozen(event.getPlayer().getUniqueId())) event.setCancelled(true);
    }

    @EventHandler
    public void onPlace(BlockPlaceEvent event) {
        if (dupeWatch.isFrozen(event.getPlayer().getUniqueId())) event.setCancelled(true);
    }

    @EventHandler
    public void onInventoryClick(InventoryClickEvent event) {
        if (event.getWhoClicked() instanceof Player player && dupeWatch.isFrozen(player.getUniqueId())) {
            event.setCancelled(true);
        }
    }

    @EventHandler
    public void onDrop(PlayerDropItemEvent event) {
        if (dupeWatch.isFrozen(event.getPlayer().getUniqueId())) event.setCancelled(true);
    }

    @EventHandler
    public void onCommand(PlayerCommandPreprocessEvent event) {
        if (dupeWatch.isFrozen(event.getPlayer().getUniqueId())) {
            event.setCancelled(true);
            event.getPlayer().sendMessage(net.kyori.adventure.text.Component.text(
                    "Команды недоступны, пока аккаунт ограничен.", net.kyori.adventure.text.format.NamedTextColor.RED));
        }
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        dupeWatch.clear(event.getPlayer());
    }
}
