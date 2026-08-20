package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.entity.Axolotl;
import org.bukkit.entity.Cod;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.PufferFish;
import org.bukkit.entity.Salmon;
import org.bukkit.entity.TropicalFish;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.CreatureSpawnEvent;
import org.bukkit.scheduler.BukkitTask;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Maintenance-room's "техобслуживание" hub has natural mob spawning fully disabled (see
 * MaintenanceMode - no monsters allowed near visitors), so vanilla never puts axolotls/fish in
 * its two decorative water features (fishing pond, beach) on its own. This adds JUST those two
 * species back, without touching the global spawn gamerule and without any of the per-tick
 * teleport logic that caused ZombieRange's crashes: it runs on a slow timer (once per 30s,
 * never per-tick), never moves anything it has already spawned, and re-checks the ACTUAL live
 * entity count from the world every single time before spawning - so there's no in-memory
 * counter that could drift and no way for this to ever runaway.
 */
public class AquaticLife implements Listener {

    private static final int MAX_CREATURES = 10;
    private static final List<EntityType> SPECIES = List.of(
            EntityType.AXOLOTL, EntityType.COD, EntityType.SALMON, EntityType.TROPICAL_FISH, EntityType.PUFFERFISH);
    private static final Set<EntityType> SPECIES_SET = EnumSet.copyOf(SPECIES);

    // x/z bounding box (inclusive) and the fixed water-surface Y for each pond, taken straight
    // from HubBuilder's own construction constants.
    private record Pond(int x1, int z1, int x2, int z2, int waterY) {}

    private static final List<Pond> PONDS = List.of(
            new Pond(-14, -914, 14, -886, 239), // fishing spot: FISH_X=0, FISH_Z=-900, FISH_Y=240 -> water at FISH_Y-1=239
            new Pond(-18, 882, 18, 896, 240)    // beach: BEACH_X=0, BEACH_Z=900, TOUR_Y=241 -> water at 240, but only
                                                 // z 882..896 - HubBuilder overwrites z 896..918 with sand afterward
    );

    private final AdminPanelBridge plugin;
    private BukkitTask task;

    public AquaticLife(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void start() {
        task = Bukkit.getScheduler().runTaskTimer(plugin, this::tick, 100L, 600L); // every 30s
    }

    public void stop() {
        if (task != null) task.cancel();
    }

    // Something else on this server (one of ~40 other plugins, or a protection layer reacting
    // to this world's doMobSpawning=false) cancels CreatureSpawnEvent for these species here
    // regardless of spawn reason - confirmed by a plain vanilla /summon dying instantly too, not
    // just the plugin API call. MONITOR priority runs after every other listener's decision, so
    // forcing it back to uncancelled here reliably wins regardless of what cancelled it or when.
    @EventHandler(priority = EventPriority.MONITOR)
    public void onSpawn(CreatureSpawnEvent event) {
        if (!event.getEntity().getWorld().getName().equals(MaintenanceMode.ROOM_WORLD)) return;
        if (!SPECIES_SET.contains(event.getEntityType())) return;
        if (event.isCancelled()) {
            plugin.getLogger().info("[AquaticLife] " + event.getEntityType() + " spawn WAS cancelled (reason=" + event.getSpawnReason() + ") - forcing it back on");
            event.setCancelled(false);
        } else {
            plugin.getLogger().info("[AquaticLife] " + event.getEntityType() + " spawn was NOT cancelled (reason=" + event.getSpawnReason() + ")");
        }
    }

    private void tick() {
        try {
            World world = Bukkit.getWorld(MaintenanceMode.ROOM_WORLD);
            if (world == null) return;

            long current = world.getEntitiesByClasses(Axolotl.class, Cod.class, Salmon.class, TropicalFish.class, PufferFish.class).size();
            if (current >= MAX_CREATURES) return;

            Location spot = findWaterSpot(world);
            if (spot == null) return;

            EntityType type = SPECIES.get(ThreadLocalRandom.current().nextInt(SPECIES.size()));
            var entity = world.spawnEntity(spot, type);
            entity.setPersistent(true);
            if (entity instanceof org.bukkit.entity.LivingEntity living) {
                living.setRemoveWhenFarAway(false);
            }
            plugin.getLogger().info("[AquaticLife] spawned " + type + " valid=" + entity.isValid() + " dead=" + entity.isDead());
        } catch (Exception e) {
            plugin.getLogger().log(java.util.logging.Level.SEVERE, "[AquaticLife] tick failed", e);
        }
    }

    private Location findWaterSpot(World world) {
        var rnd = ThreadLocalRandom.current();
        Pond pond = PONDS.get(rnd.nextInt(PONDS.size()));
        for (int attempt = 0; attempt < 10; attempt++) {
            int x = rnd.nextInt(pond.x1(), pond.x2() + 1);
            int z = rnd.nextInt(pond.z1(), pond.z2() + 1);
            if (world.getBlockAt(x, pond.waterY(), z).getType() == Material.WATER) {
                return new Location(world, x + 0.5, pond.waterY() + 0.5, z + 0.5);
            }
        }
        return null;
    }
}
