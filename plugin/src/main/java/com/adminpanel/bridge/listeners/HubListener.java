package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.HubManager;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.player.PlayerInteractEntityEvent;
import org.bukkit.persistence.PersistentDataType;

public class HubListener implements Listener {

    private final HubManager hubManager;

    public HubListener(HubManager hubManager) {
        this.hubManager = hubManager;
    }

    @EventHandler
    public void onNpcClick(PlayerInteractEntityEvent event) {
        String action = event.getRightClicked().getPersistentDataContainer()
                .get(HubManager.ACTION_KEY, PersistentDataType.STRING);
        if (action == null) return;
        event.setCancelled(true);
        hubManager.handleNpcClick((Player) event.getPlayer(), action);
    }

    @EventHandler
    public void onMenuClick(InventoryClickEvent event) {
        String title = event.getView().title() == null ? "" :
                net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer.plainText()
                        .serialize(event.getView().title());
        boolean isHubMenu = title.equals(HubManager.PVP_MENU_TITLE) || title.equals(HubManager.TOUR_MENU_TITLE);
        if (!isHubMenu) return;
        event.setCancelled(true);
        if (event.getCurrentItem() == null || event.getCurrentItem().getItemMeta() == null) return;
        String action = event.getCurrentItem().getItemMeta().getPersistentDataContainer()
                .get(HubManager.MENU_ITEM_KEY, PersistentDataType.STRING);
        if (action == null) return;
        if (event.getWhoClicked() instanceof Player player) {
            hubManager.handleMenuClick(player, action);
        }
    }
}
