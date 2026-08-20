package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.XRayWatch;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.player.PlayerQuitEvent;

public class XRayListener implements Listener {

    private final XRayWatch xRayWatch;

    public XRayListener(XRayWatch xRayWatch) {
        this.xRayWatch = xRayWatch;
    }

    @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true)
    public void onBreak(BlockBreakEvent event) {
        xRayWatch.onBlockBreak(event.getPlayer(), event.getBlock().getType());
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        Player player = event.getPlayer();
        xRayWatch.clear(player);
    }
}
