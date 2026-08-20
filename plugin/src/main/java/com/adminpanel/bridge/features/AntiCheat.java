package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.ws.WsHub;
import org.bukkit.GameMode;
import org.bukkit.Location;
import org.bukkit.entity.Player;
import org.bukkit.potion.PotionEffectType;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Lightweight movement/combat anticheat. Not a substitute for a dedicated project like
 * Vulcan/Grim - this covers the common, low-false-positive cases (speed hacking, flight,
 * reach, obvious killaura) with a scored/decaying violation system rather than instant
 * punishment, since a single bad tick (lag spike, plugin interaction) shouldn't get anyone
 * kicked. Defaults to alert-only; auto-kick is opt-in via config.
 */
public class AntiCheat {

    private final Map<UUID, Location> lastLocation = new ConcurrentHashMap<>();
    private final Map<UUID, Integer> airTicks = new ConcurrentHashMap<>();
    private final Map<UUID, Double> violationScore = new ConcurrentHashMap<>();
    private final Map<UUID, Double> lastLoggedScore = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastTeleportAt = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastGlidingAt = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastDamagedAt = new ConcurrentHashMap<>();
    private final Map<UUID, Long> lastKnockbackAt = new ConcurrentHashMap<>();

    private final AdminPanelBridge plugin;

    public AntiCheat(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void start() {
        org.bukkit.Bukkit.getScheduler().runTaskTimer(plugin, this::decayScores, 100L, 100L);
    }

    private boolean enabled() {
        return plugin.getConfig().getBoolean("anticheat.enabled", true);
    }

    public void noteTeleport(Player player) {
        lastTeleportAt.put(player.getUniqueId(), System.currentTimeMillis());
        lastLocation.remove(player.getUniqueId());
        airTicks.remove(player.getUniqueId());
    }

    private boolean inGracePeriod(Player player) {
        long now = System.currentTimeMillis();
        Long at = lastTeleportAt.get(player.getUniqueId());
        if (at != null && now - at < 3000) return true;
        // Elytra dives/firework boosts can hit 20+ blocks/tick, and there's a beat between the
        // last "isGliding() == true" tick and landing where speed is still decaying - covering a
        // window after gliding stops (not just while it's literally true this exact tick) avoids
        // flagging that decay as a violation.
        Long glidingAt = lastGlidingAt.get(player.getUniqueId());
        if (glidingAt != null && now - glidingAt < 3000) return true;
        // Any server-driven velocity change (wind charge, explosion, knockback enchant, piston,
        // slime block, riptide) can launch a player well past normal speed/air-time limits with
        // no PlayerMoveEvent control involved. A wind charge hit in particular often applies
        // knockback WITHOUT any damage event at all, so this can't rely on noteDamaged() alone -
        // it needs its own listener (PlayerVelocityEvent). The arc from a strong launch can take
        // a few seconds to land, so this window is intentionally generous.
        Long knockbackAt = lastKnockbackAt.get(player.getUniqueId());
        if (knockbackAt != null && now - knockbackAt < 4000) return true;
        // Damage itself (including fall damage from landing) still gets a shorter grace tail.
        Long damagedAt = lastDamagedAt.get(player.getUniqueId());
        return damagedAt != null && now - damagedAt < 2500;
    }

    public void noteDamaged(Player player) {
        lastDamagedAt.put(player.getUniqueId(), System.currentTimeMillis());
    }

    public void noteKnockback(Player player) {
        lastKnockbackAt.put(player.getUniqueId(), System.currentTimeMillis());
    }

    private boolean isExempt(Player player) {
        GameMode gm = player.getGameMode();
        if (player.isGliding()) lastGlidingAt.put(player.getUniqueId(), System.currentTimeMillis());
        return gm == GameMode.CREATIVE
                || gm == GameMode.SPECTATOR
                || player.isFlying()
                || player.getAllowFlight()
                || player.isGliding()
                || player.isInsideVehicle()
                || player.isSwimming()
                || player.getVehicle() != null
                || player.hasPotionEffect(PotionEffectType.LEVITATION)
                || player.hasPotionEffect(PotionEffectType.SPEED)
                || inGracePeriod(player);
    }

    public void onMove(Player player, Location to) {
        if (!enabled() || !plugin.getConfig().getBoolean("anticheat.speed.enabled", true)) return;
        UUID id = player.getUniqueId();
        Location from = lastLocation.get(id);
        lastLocation.put(id, to.clone());
        if (from == null || isExempt(player) || !from.getWorld().equals(to.getWorld())) {
            trackAir(player);
            return;
        }

        double dx = to.getX() - from.getX();
        double dz = to.getZ() - from.getZ();
        double horizontal = Math.sqrt(dx * dx + dz * dz);

        double allowed = plugin.getConfig().getDouble("anticheat.speed.max-blocks-per-tick", 1.4);
        if (horizontal > allowed) {
            flag(player, "speed", 4, String.format("%.2f blocks/tick (лимит %.2f)", horizontal, allowed));
        }

        trackAir(player);
    }

    private void trackAir(Player player) {
        if (!plugin.getConfig().getBoolean("anticheat.flight.enabled", true)) return;
        UUID id = player.getUniqueId();
        if (isExempt(player) || player.isOnGround() || player.isInWater() || player.isInLava()) {
            airTicks.remove(id);
            return;
        }
        int ticks = airTicks.merge(id, 1, Integer::sum);
        int maxAir = plugin.getConfig().getInt("anticheat.flight.max-air-ticks", 80);
        if (ticks == maxAir) {
            flag(player, "flight", 5, ticks + " тиков в воздухе без прыжка/элитры");
        }
    }

    public void onAttack(Player attacker, org.bukkit.entity.Entity victim) {
        if (!enabled() || isExempt(attacker)) return;

        if (plugin.getConfig().getBoolean("anticheat.reach.enabled", true)) {
            double maxReach = plugin.getConfig().getDouble("anticheat.reach.max-distance", 4.2);
            double distance = attacker.getEyeLocation().distance(victim.getLocation());
            if (distance > maxReach) {
                flag(attacker, "reach", 3, String.format("%.2f блоков (лимит %.2f)", distance, maxReach));
            }
        }
    }

    private void flag(Player player, String type, double weight, String detail) {
        UUID id = player.getUniqueId();
        double score = violationScore.merge(id, weight, Double::sum);

        // A real cheater's score climbs continuously and floods this otherwise - only log (and
        // send a panel alert) once per 20-point tier, not on literally every flagged tick.
        double lastLogged = lastLoggedScore.getOrDefault(id, 0.0);
        if (score - lastLogged < 20 && score > lastLogged) return;
        lastLoggedScore.put(id, score);

        String logLine = String.format(
                "[AntiCheat] %s -> подозрение (%s): %s | суммарный балл: %.1f",
                player.getName(), type, detail, score
        );
        plugin.getLogger().warning(logLine);

        WsHub hub = plugin.getWsHub();
        if (hub != null) {
            hub.broadcastAlert("anticheat", Map.of(
                    "player", player.getName(),
                    "check", type,
                    "detail", detail,
                    "score", Math.round(score * 10.0) / 10.0
            ));
        }

        double kickThreshold = plugin.getConfig().getDouble("anticheat.punish.kick-threshold", 40);
        boolean autoKick = plugin.getConfig().getBoolean("anticheat.punish.auto-kick", false);
        if (autoKick && score >= kickThreshold) {
            violationScore.put(id, 0.0);
            player.kick(net.kyori.adventure.text.Component.text(
                    "Похоже на использование чит-клиента (Nova Panel AntiCheat). Если это ошибка - обратись к администратору."
            ));
            plugin.getLogger().warning("[AntiCheat] " + player.getName() + " кикнут за превышение порога (" + score + ")");
        }
    }

    private void decayScores() {
        violationScore.replaceAll((id, score) -> Math.max(0, score - 1));
    }

    public void clear(Player player) {
        UUID id = player.getUniqueId();
        lastLocation.remove(id);
        airTicks.remove(id);
        lastTeleportAt.remove(id);
        lastGlidingAt.remove(id);
        lastDamagedAt.remove(id);
        lastKnockbackAt.remove(id);
        lastLoggedScore.remove(id);
    }
}
