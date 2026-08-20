package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.World;
import org.bukkit.attribute.Attribute;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.entity.Player;
import org.bukkit.entity.Zombie;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.scheduler.BukkitTask;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Shooting-gallery zombies: each lane walks a straight line between two points, bouncing at the
 * ends. Base speed is slow; every arrow hit from a player speeds the current zombie up another
 * 10% (compounding), so a lane gets harder to hit the longer it survives. Whoever lands the hit
 * that kills it is credited with that run's peak speed multiplier as their score - persisted
 * per-player as their best, since that's the "record" the run is chasing.
 */
public class ZombieRange {

    public static final NamespacedKey SPEED_KEY = new NamespacedKey("adminpanelbridge", "zr_speed");
    public static final NamespacedKey LANE_KEY = new NamespacedKey("adminpanelbridge", "zr_lane");
    public static final NamespacedKey LAST_HITTER_KEY = new NamespacedKey("adminpanelbridge", "zr_last_hitter");

    private static final double BASE_STEP_PER_TICK = 0.045; // ~0.9 blocks/sec walking pace
    private static final double SPEED_MULTIPLIER_PER_HIT = 1.10;

    // fixedY == null means "follow terrain" (auto-detect ground height every tick, as before);
    // a non-null value pins the lane at that exact Y always, for builds where highest-block
    // detection would pick the wrong surface (overhangs, floating platforms with air below, etc).
    public record Lane(String name, String world, int x1, int z1, int x2, int z2, Integer fixedY) {}

    // Crashed the whole server once already: a zombie teleported into solid ground every tick
    // (missing +1 on the ground-height Y) started dying and respawning every single tick, and
    // nothing capped how often that could happen, so it piled up dozens of corpses per second
    // at one spot until vanilla's per-tick entity-collision check choked the main thread solid
    // (that's what the watchdog's "stuck in LivingEntity.pushEntities" thread dump was). Fixed
    // the Y offset, but ALSO hard-capping respawn attempts per lane so no future bug in this
    // class can ever runaway-spawn again - a lane that can't sustain a live zombie just stays
    // empty and logs once, instead of hammering the server.
    private static final int MAX_RESPAWNS_PER_WINDOW = 3;
    private static final long RESPAWN_WINDOW_TICKS = 40L; // 2s

    private final AdminPanelBridge plugin;
    private final Map<String, Lane> lanes = new HashMap<>();
    private final Map<String, Zombie> activeZombie = new HashMap<>();
    private final Map<String, Double> laneProgress = new HashMap<>(); // 0..1 along the lane
    private final Map<String, Integer> laneDirection = new HashMap<>(); // +1 or -1
    private final Map<String, Long> respawnWindowStart = new HashMap<>();
    private final Map<String, Integer> respawnCountInWindow = new HashMap<>();
    private final java.util.Set<String> stalledLanes = new java.util.HashSet<>();
    private long tickCounter = 0;
    private BukkitTask tickTask;

    public ZombieRange(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void start() {
        loadLanes();
        tickTask = Bukkit.getScheduler().runTaskTimer(plugin, this::tick, 20L, 1L);
    }

    public void stop() {
        if (tickTask != null) tickTask.cancel();
    }

    /** Returns null (creates nothing) if the world name doesn't match any loaded world. */
    public Lane createLane(String name, String world, int x1, int z1, int x2, int z2, Integer fixedY) {
        if (Bukkit.getWorld(world) == null) return null;
        Lane lane = new Lane(name, world, x1, z1, x2, z2, fixedY);
        lanes.put(name, lane);
        laneProgress.put(name, 0.0);
        laneDirection.put(name, 1);
        stalledLanes.remove(name);
        respawnWindowStart.remove(name);
        respawnCountInWindow.remove(name);
        saveLanes();
        spawnForLane(lane);
        return lane;
    }

    public boolean removeLane(String name) {
        Lane lane = lanes.remove(name);
        if (lane == null) return false;
        Zombie zombie = activeZombie.remove(name);
        laneProgress.remove(name);
        laneDirection.remove(name);
        respawnWindowStart.remove(name);
        respawnCountInWindow.remove(name);
        stalledLanes.remove(name);
        if (zombie != null && zombie.isValid()) zombie.remove();
        saveLanes();
        return true;
    }

    public List<String> laneNames() {
        return new ArrayList<>(lanes.keySet());
    }

    private void loadLanes() {
        ConfigurationSection section = plugin.getConfig().getConfigurationSection("zombie-range.lanes");
        if (section == null) return;
        for (String name : section.getKeys(false)) {
            ConfigurationSection l = section.getConfigurationSection(name);
            if (l == null) continue;
            if (Bukkit.getWorld(l.getString("world", "")) == null) {
                plugin.getLogger().warning("[ZombieRange] skipping lane \"" + name + "\" - world \"" + l.getString("world") + "\" doesn't exist");
                continue;
            }
            Integer fixedY = l.contains("y") ? l.getInt("y") : null;
            Lane lane = new Lane(name, l.getString("world"), l.getInt("x1"), l.getInt("z1"), l.getInt("x2"), l.getInt("z2"), fixedY);
            lanes.put(name, lane);
            laneProgress.put(name, 0.0);
            laneDirection.put(name, 1);
            spawnForLane(lane);
        }
    }

    private void saveLanes() {
        plugin.getConfig().set("zombie-range.lanes", null);
        for (Lane lane : lanes.values()) {
            String base = "zombie-range.lanes." + lane.name();
            plugin.getConfig().set(base + ".world", lane.world());
            plugin.getConfig().set(base + ".x1", lane.x1());
            plugin.getConfig().set(base + ".z1", lane.z1());
            plugin.getConfig().set(base + ".x2", lane.x2());
            plugin.getConfig().set(base + ".z2", lane.z2());
            if (lane.fixedY() != null) plugin.getConfig().set(base + ".y", lane.fixedY());
        }
        plugin.saveConfig();
    }

    private void tick() {
        tickCounter++;
        for (Lane lane : lanes.values()) {
            if (stalledLanes.contains(lane.name())) continue;

            Zombie zombie = activeZombie.get(lane.name());
            if (zombie == null || !zombie.isValid() || zombie.isDead()) {
                if (canAttemptRespawn(lane.name())) {
                    spawnForLane(lane);
                } else {
                    stalledLanes.add(lane.name());
                    plugin.getLogger().warning("[ZombieRange] lane \"" + lane.name()
                            + "\" respawned too many times in " + (RESPAWN_WINDOW_TICKS / 20) + "s - "
                            + "pausing it instead of risking another runaway spawn loop. Use /тир убрать+создать to reset it.");
                }
                continue;
            }
            advance(lane, zombie);
        }
    }

    /** Hard cap on how often a lane may (re)spawn its zombie, so a bug elsewhere can never turn
     *  into an entity flood like the one that took the whole server down last time. */
    private boolean canAttemptRespawn(String laneName) {
        long windowStart = respawnWindowStart.getOrDefault(laneName, 0L);
        if (tickCounter - windowStart > RESPAWN_WINDOW_TICKS) {
            respawnWindowStart.put(laneName, tickCounter);
            respawnCountInWindow.put(laneName, 0);
        }
        int count = respawnCountInWindow.getOrDefault(laneName, 0);
        if (count >= MAX_RESPAWNS_PER_WINDOW) return false;
        respawnCountInWindow.put(laneName, count + 1);
        return true;
    }

    private void advance(Lane lane, Zombie zombie) {
        double speed = zombie.getPersistentDataContainer().getOrDefault(SPEED_KEY, PersistentDataType.DOUBLE, 1.0);
        double length = Math.hypot(lane.x2() - lane.x1(), lane.z2() - lane.z1());
        if (length < 1) length = 1;

        double progress = laneProgress.getOrDefault(lane.name(), 0.0);
        int dir = laneDirection.getOrDefault(lane.name(), 1);
        double step = (BASE_STEP_PER_TICK * speed) / length;
        progress += step * dir;

        if (progress >= 1.0) {
            progress = 1.0;
            dir = -1;
        } else if (progress <= 0.0) {
            progress = 0.0;
            dir = 1;
        }
        laneProgress.put(lane.name(), progress);
        laneDirection.put(lane.name(), dir);

        double x = lane.x1() + (lane.x2() - lane.x1()) * progress;
        double z = lane.z1() + (lane.z2() - lane.z1()) * progress;
        World world = zombie.getWorld();
        // A fixed Y (set explicitly at creation) skips terrain-following entirely - the safer,
        // predictable option on builds where highest-block detection would guess wrong (overhangs,
        // platforms with air below). Without one, +1 on top of the ground: getHighestBlockYAt
        // returns the topmost SOLID block's Y, and standing ON it means feet at groundY+1 - missing
        // that +1 is exactly what caused the runaway-death-and-respawn crash before.
        int y = lane.fixedY() != null ? lane.fixedY() : world.getHighestBlockYAt((int) Math.round(x), (int) Math.round(z)) + 1;

        Location next = new Location(world, x, y, z);
        // Face the direction of travel so it visibly looks like it's patrolling, not sliding sideways.
        float yaw = (float) Math.toDegrees(Math.atan2(-(lane.x2() - lane.x1()) * dir, (lane.z2() - lane.z1()) * dir));
        next.setYaw(yaw);
        zombie.teleport(next);
    }

    private void spawnForLane(Lane lane) {
        World world = Bukkit.getWorld(lane.world());
        if (world == null) return;
        int y = lane.fixedY() != null ? lane.fixedY() : world.getHighestBlockYAt(lane.x1(), lane.z1()) + 1;
        Location spawn = new Location(world, lane.x1() + 0.5, y, lane.z1() + 0.5);

        Zombie zombie = world.spawn(spawn, Zombie.class, z -> {
            z.setAI(false);
            z.setSilent(false);
            z.setCollidable(false);
            z.setCanPickupItems(false);
            z.setShouldBurnInDay(false);
            z.getAttribute(Attribute.MAX_HEALTH).setBaseValue(20.0);
            z.setHealth(20.0);
            z.getPersistentDataContainer().set(SPEED_KEY, PersistentDataType.DOUBLE, 1.0);
            z.getPersistentDataContainer().set(LANE_KEY, PersistentDataType.STRING, lane.name());
            z.customName(Component.text("Тир: 100%", NamedTextColor.YELLOW));
            z.setCustomNameVisible(true);
        });
        activeZombie.put(lane.name(), zombie);
        laneProgress.put(lane.name(), 0.0);
        laneDirection.put(lane.name(), 1);
    }

    /** Called by the arrow-hit listener. Bumps this zombie's speed 10% and updates its nametag. */
    public void onArrowHit(Zombie zombie, Player shooter) {
        var pdc = zombie.getPersistentDataContainer();
        double speed = pdc.getOrDefault(SPEED_KEY, PersistentDataType.DOUBLE, 1.0);
        speed *= SPEED_MULTIPLIER_PER_HIT;
        pdc.set(SPEED_KEY, PersistentDataType.DOUBLE, speed);
        pdc.set(LAST_HITTER_KEY, PersistentDataType.STRING, shooter.getUniqueId().toString());
        zombie.customName(Component.text("Тир: " + Math.round(speed * 100) + "%", NamedTextColor.YELLOW));
    }

    /** Called on death - records the killer's score if it beats their personal best. */
    public void onZombieDeath(Zombie zombie) {
        var pdc = zombie.getPersistentDataContainer();
        double speed = pdc.getOrDefault(SPEED_KEY, PersistentDataType.DOUBLE, 1.0);
        String hitterId = pdc.get(LAST_HITTER_KEY, PersistentDataType.STRING);
        if (hitterId == null) return;

        Player killer = Bukkit.getPlayer(UUID.fromString(hitterId));
        int scorePercent = (int) Math.round(speed * 100);
        String path = "zombie-range.records." + hitterId;
        int best = plugin.getConfig().getInt(path, 0);
        if (scorePercent > best) {
            plugin.getConfig().set(path, scorePercent);
            plugin.saveConfig();
            if (killer != null) {
                killer.sendMessage(Component.text(
                        "Новый рекорд в тире: " + scorePercent + "% скорости! (было " + best + "%)",
                        NamedTextColor.GOLD));
            }
        } else if (killer != null) {
            killer.sendMessage(Component.text(
                    "Зомби добит на " + scorePercent + "% скорости. Твой рекорд: " + best + "%.",
                    NamedTextColor.GRAY));
        }
    }

    public void sendLeaderboard(org.bukkit.command.CommandSender sender) {
        ConfigurationSection records = plugin.getConfig().getConfigurationSection("zombie-range.records");
        if (records == null || records.getKeys(false).isEmpty()) {
            sender.sendMessage(Component.text("Рекордов в тире пока нет.", NamedTextColor.GRAY));
            return;
        }
        sender.sendMessage(Component.text("=== Рекорды тира ===", NamedTextColor.GOLD));
        records.getKeys(false).stream()
                .map(id -> Map.entry(id, records.getInt(id)))
                .sorted((a, b) -> b.getValue() - a.getValue())
                .limit(10)
                .forEach(e -> {
                    String name = Bukkit.getOfflinePlayer(UUID.fromString(e.getKey())).getName();
                    sender.sendMessage(Component.text((name != null ? name : e.getKey()) + ": " + e.getValue() + "%",
                            NamedTextColor.YELLOW));
                });
    }
}
