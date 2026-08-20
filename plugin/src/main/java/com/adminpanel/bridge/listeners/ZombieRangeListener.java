package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.ZombieRange;
import org.bukkit.entity.Arrow;
import org.bukkit.entity.Player;
import org.bukkit.entity.Zombie;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.persistence.PersistentDataType;

/** Routes arrow hits and deaths on shooting-range zombies (tagged via {@link ZombieRange#LANE_KEY}) back to the manager. */
public class ZombieRangeListener implements Listener {

    private final ZombieRange zombieRange;

    public ZombieRangeListener(ZombieRange zombieRange) {
        this.zombieRange = zombieRange;
    }

    private boolean isRangeZombie(Zombie zombie) {
        return zombie.getPersistentDataContainer().has(ZombieRange.LANE_KEY, PersistentDataType.STRING);
    }

    @EventHandler
    public void onDamage(EntityDamageByEntityEvent event) {
        if (!(event.getEntity() instanceof Zombie zombie) || !isRangeZombie(zombie)) return;
        if (!(event.getDamager() instanceof Arrow arrow)) return;
        if (!(arrow.getShooter() instanceof Player shooter)) return;
        zombieRange.onArrowHit(zombie, shooter);
    }

    @EventHandler
    public void onDeath(EntityDeathEvent event) {
        if (!(event.getEntity() instanceof Zombie zombie) || !isRangeZombie(zombie)) return;
        zombieRange.onZombieDeath(zombie);
    }
}
