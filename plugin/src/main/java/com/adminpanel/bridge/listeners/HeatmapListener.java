package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.HeatmapTracker;
import org.bukkit.entity.EntityType;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityExplodeEvent;
import org.bukkit.event.entity.PlayerDeathEvent;

public class HeatmapListener implements Listener {

    private final HeatmapTracker heatmap;

    public HeatmapListener(HeatmapTracker heatmap) {
        this.heatmap = heatmap;
    }

    @EventHandler
    public void onDeath(PlayerDeathEvent event) {
        heatmap.record(HeatmapTracker.Kind.DEATH, event.getEntity().getLocation());
    }

    @EventHandler(ignoreCancelled = true)
    public void onPlace(BlockPlaceEvent event) {
        heatmap.record(HeatmapTracker.Kind.BUILD, event.getBlock().getLocation());
    }

    @EventHandler
    public void onExplode(EntityExplodeEvent event) {
        if (event.getEntityType() == EntityType.TNT || event.getEntityType() == EntityType.TNT_MINECART) {
            heatmap.record(HeatmapTracker.Kind.TNT, event.getLocation());
        }
    }
}
