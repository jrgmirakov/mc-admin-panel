package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.WorldCreator;
import org.bukkit.WorldType;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * A plain, empty world an admin can build a cheat-testing arena in by hand (parkour, PVP checks,
 * whatever they want to eyeball a suspect against) - this plugin only owns the teleport-there-
 * and-back toggle, not the world's contents. Deliberately does NOT touch gamerules, inventory,
 * or apply any of the maintenance hub's protections - the whole point is to observe normal play.
 */
public class CheckMode {

    public static final String CHECK_WORLD = "check_world";

    /** Where the escorting admin came from and what gamemode to restore, keyed by the TARGET's
     *  UUID - lets a different admin than the one who sent them still release them cleanly. */
    private record AdminEscort(UUID adminId, Location returnLocation, GameMode previousGameMode) {}

    private final AdminPanelBridge plugin;
    private final Map<UUID, Location> returnLocations = new ConcurrentHashMap<>();
    private final Map<UUID, AdminEscort> escorts = new ConcurrentHashMap<>();

    public CheckMode(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public World ensureWorldExists() {
        World world = Bukkit.getWorld(CHECK_WORLD);
        if (world != null) return world;
        WorldCreator creator = new WorldCreator(CHECK_WORLD);
        creator.type(WorldType.FLAT);
        creator.generatorSettings("{\"layers\":[],\"biome\":\"minecraft:the_void\"}");
        creator.environment(World.Environment.NORMAL);
        creator.generateStructures(false);
        World created = Bukkit.createWorld(creator);
        if (created != null) created.setSpawnLocation(0, 65, 0);
        return created;
    }

    public boolean isInCheck(Player player) {
        return returnLocations.containsKey(player.getUniqueId());
    }

    /** Toggles the target: sends them to the check world if they're not there, brings them back
     *  (with everything they had - nothing about their inventory is touched either way) if they are.
     *  If the sender running the command is a player (not console), they get escorted along in
     *  creative mode so they can actually watch the check, and brought back with their original
     *  gamemode restored when the target is released - regardless of who releases them. */
    public void toggle(Player target, CommandSender sender) {
        if (isInCheck(target)) {
            releaseFromCheck(target);
        } else {
            sendToCheck(target, sender);
        }
    }

    private void sendToCheck(Player target, CommandSender sender) {
        World world = ensureWorldExists();
        if (world == null) return;
        returnLocations.put(target.getUniqueId(), target.getLocation());
        target.teleport(world.getSpawnLocation());

        if (sender instanceof Player admin && !admin.getUniqueId().equals(target.getUniqueId())) {
            escorts.put(target.getUniqueId(), new AdminEscort(admin.getUniqueId(), admin.getLocation(), admin.getGameMode()));
            admin.teleport(world.getSpawnLocation());
            admin.setGameMode(GameMode.CREATIVE);
        }
    }

    private void releaseFromCheck(Player target) {
        Location back = returnLocations.remove(target.getUniqueId());
        if (back != null && back.getWorld() != null) {
            target.teleport(back);
        } else {
            World main = Bukkit.getWorlds().get(0);
            target.teleport(main.getSpawnLocation());
        }

        AdminEscort escort = escorts.remove(target.getUniqueId());
        if (escort != null) {
            Player admin = Bukkit.getPlayer(escort.adminId());
            if (admin != null) {
                admin.teleport(escort.returnLocation());
                admin.setGameMode(escort.previousGameMode());
            }
        }
    }
}
