package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.GameRule;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.WorldCreator;
import org.bukkit.WorldType;
import org.bukkit.block.BlockFace;
import org.bukkit.block.data.BlockData;
import org.bukkit.block.data.Directional;
import org.bukkit.block.data.type.Bed;
import org.bukkit.block.data.type.Lantern;
import org.bukkit.entity.Player;
import org.bukkit.permissions.PermissionAttachment;

import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import static com.adminpanel.bridge.features.BuildUtil.*;

/**
 * There's no proxy (Velocity/BungeeCord) in front of this server, so a real "hop players to a
 * standby stub server without dropping them from the game" isn't possible without standing up a
 * whole second server + proxy layer. Instead, a second, self-owned world gets the same practical
 * result: non-bypass players get teleported into a dedicated "maintenance room" instead of being
 * kicked, can hang out (with voice chat + minigames) until work is done, and get sent back to
 * where they were once it's over.
 *
 * The world is created directly via WorldCreator as a true void (flat, empty layers, the_void
 * biome) - no generated terrain at all, so there is never anything to see or wander into besides
 * whatever this plugin explicitly builds. It no longer depends on Multiverse-Core to exist.
 */
public class MaintenanceMode {

    public static final String ROOM_WORLD = "maintenance_room";
    public static final int CX = 0, CZ = 0, FLOOR_Y = 250;
    public static final int HALF = 40; // room spans -40..+40 on X/Z (81x81 footprint)
    public static final int HEIGHT = 12; // floor to ceiling

    private final AdminPanelBridge plugin;
    private final Map<UUID, Location> returnLocations = new ConcurrentHashMap<>();
    private final Map<UUID, PermissionAttachment> voiceAttachments = new ConcurrentHashMap<>();

    public MaintenanceMode(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public boolean isEnabled() {
        return plugin.getConfig().getBoolean("maintenance.enabled", false);
    }

    public boolean isVoiceEnabled() {
        return plugin.getConfig().getBoolean("maintenance.voice-enabled", true);
    }

    public void setEnabled(boolean enabled) {
        plugin.getConfig().set("maintenance.enabled", enabled);
        plugin.saveConfig();

        if (enabled) {
            ensureRoomBuilt();
            Bukkit.broadcast(Component.text(
                    "⚠ Сервер уходит на технические работы. Скоро откроемся!", NamedTextColor.RED));
            Location room = roomSpawn();
            if (room != null) {
                for (Player p : java.util.List.copyOf(Bukkit.getOnlinePlayers())) {
                    if (bypasses(p)) continue;
                    try {
                        sendToRoom(p);
                    } catch (Exception e) {
                        plugin.getLogger().log(java.util.logging.Level.SEVERE,
                                "[MaintenanceMode] failed to send " + p.getName() + " to maintenance room", e);
                    }
                }
            }
        } else {
            Bukkit.broadcast(Component.text(
                    "✔ Технические работы завершены, сервер снова открыт.", NamedTextColor.GREEN));
            World room = Bukkit.getWorld(ROOM_WORLD);
            if (room != null) {
                for (Player p : java.util.List.copyOf(room.getPlayers())) {
                    try {
                        releaseFromRoom(p);
                    } catch (Exception e) {
                        plugin.getLogger().log(java.util.logging.Level.SEVERE,
                                "[MaintenanceMode] failed to release " + p.getName() + " from maintenance room", e);
                    }
                }
            }
        }
    }

    public void setVoiceEnabled(boolean enabled) {
        plugin.getConfig().set("maintenance.voice-enabled", enabled);
        plugin.saveConfig();
        World room = Bukkit.getWorld(ROOM_WORLD);
        if (room == null) return;
        for (Player p : room.getPlayers()) applyVoicePermission(p, enabled);
    }

    public Component kickMessage() {
        return Component.text("Сервер на техническом обслуживании.\n", NamedTextColor.RED)
                .append(Component.text("Скоро откроемся! Загляни чуть позже.", NamedTextColor.GRAY));
    }

    public Component motdLine() {
        return Component.text("Сервер на тех обслуживании", NamedTextColor.RED);
    }

    public boolean bypasses(java.util.UUID uuid) {
        return Bukkit.getOfflinePlayer(uuid).isOp();
    }

    public boolean bypasses(Player player) {
        return player.isOp() || player.hasPermission("adminpanel.maintenance.bypass");
    }

    /** Spawn point sits near the room's edge, well clear of the campfire centrepiece - players
     *  used to materialize standing inside the fire itself when this matched the campfire spot. */
    public Location roomSpawn() {
        World world = Bukkit.getWorld(ROOM_WORLD);
        if (world == null) return null;
        return new Location(world, CX + 0.5, FLOOR_Y + 1, CZ + HALF - 8.5);
    }

    /** Teleports a player into the room, remembering where to send them back once maintenance ends. */
    public void sendToRoom(Player player) {
        Location room = roomSpawn();
        if (room == null) return; // world not created yet - listener falls back to a kick instead
        returnLocations.putIfAbsent(player.getUniqueId(), player.getLocation());
        player.teleport(room);
        player.sendMessage(Component.text(
                "Сервер на технических работах — подожди здесь, скоро вернём тебя обратно.",
                NamedTextColor.YELLOW));
        applyVoicePermission(player, isVoiceEnabled());
    }

    public void releaseFromRoom(Player player) {
        clearVoicePermission(player);
        Location back = returnLocations.remove(player.getUniqueId());
        if (back != null && back.getWorld() != null) {
            player.teleport(back);
        } else {
            World main = Bukkit.getWorlds().get(0);
            player.teleport(main.getSpawnLocation());
        }
    }

    public void forgetReturnLocation(Player player) {
        returnLocations.remove(player.getUniqueId());
        clearVoicePermission(player);
    }

    /** Called on quit: only clears the (now-invalid) permission attachment, keeps the return
     *  location so a player who reconnects while maintenance is still on gets sent to the room
     *  again but is still remembered to go back to where they originally were. */
    public void cleanupOnQuit(Player player) {
        clearVoicePermission(player);
    }

    private void applyVoicePermission(Player player, boolean allow) {
        clearVoicePermission(player);
        PermissionAttachment attachment = player.addAttachment(plugin);
        attachment.setPermission("voicechat.speak", allow);
        attachment.setPermission("voicechat.listen", allow);
        voiceAttachments.put(player.getUniqueId(), attachment);
    }

    private void clearVoicePermission(Player player) {
        PermissionAttachment existing = voiceAttachments.remove(player.getUniqueId());
        if (existing != null) {
            try {
                player.removeAttachment(existing);
            } catch (IllegalArgumentException ignored) {
                // already removed (e.g. player relogged) - fine
            }
        }
    }

    // ---------- World + room construction ----------

    /** Creates the room's world as a genuine void (no generated terrain at all) if it doesn't
     *  exist yet. Safe to call repeatedly - a no-op once the world is loaded. */
    public World ensureWorldExists() {
        World world = Bukkit.getWorld(ROOM_WORLD);
        if (world != null) return world;
        WorldCreator creator = new WorldCreator(ROOM_WORLD);
        creator.type(WorldType.FLAT);
        creator.generatorSettings("{\"layers\":[],\"biome\":\"minecraft:the_void\"}");
        creator.environment(World.Environment.NORMAL);
        creator.generateStructures(false);
        return Bukkit.createWorld(creator);
    }

    /** Builds the room once, the first time the world exists and maintenance is turned on. */
    public void ensureRoomBuilt() {
        World world = ensureWorldExists();
        if (plugin.getConfig().getBoolean("maintenance.room-built", false)) return;

        configureWorld(world);
        buildRoom(world);

        plugin.getConfig().set("maintenance.room-built", true);
        plugin.saveConfig();
    }

    private void configureWorld(World world) {
        world.setTime(18000L); // fixed night, so the glass walls/ceiling show a starry sky
        world.setStorm(false);
        world.setThundering(false);
        world.setGameRule(GameRule.DO_DAYLIGHT_CYCLE, false);
        world.setGameRule(GameRule.DO_WEATHER_CYCLE, false);
        world.setGameRule(GameRule.DO_MOB_SPAWNING, false);
        world.setGameRule(GameRule.KEEP_INVENTORY, true);
        world.setPVP(true);
        world.setSpawnLocation(CX, FLOOR_Y + 1, CZ + HALF - 8);
    }

    private void buildRoom(World world) {
        int minX = CX - HALF, maxX = CX + HALF;
        int minZ = CZ - HALF, maxZ = CZ + HALF;
        int ceilingY = FLOOR_Y + HEIGHT;

        // Floor: stone-brick border, dark oak plank field
        for (int x = minX; x <= maxX; x++) {
            for (int z = minZ; z <= maxZ; z++) {
                boolean border = (x == minX || x == maxX || z == minZ || z == maxZ);
                world.getBlockAt(x, FLOOR_Y, z).setType(border ? Material.POLISHED_ANDESITE : Material.DARK_OAK_PLANKS, false);
            }
        }
        // A big rug field around the campfire (kept well away from the spawn point).
        fillBox(world, CX - 6, FLOOR_Y + 1, CZ - 6, CX + 6, FLOOR_Y + 1, CZ + 6, Material.RED_CARPET);
        world.getBlockAt(CX, FLOOR_Y + 1, CZ).setType(Material.AIR, false); // campfire goes here instead

        // Walls: glass field, stone-brick trim at the very top/bottom rows, dark oak log corners
        for (int y = FLOOR_Y + 1; y < ceilingY; y++) {
            boolean trim = (y == FLOOR_Y + 1 || y == ceilingY - 1);
            Material wallMat = trim ? Material.STONE_BRICKS : Material.GLASS;
            for (int x = minX; x <= maxX; x++) {
                world.getBlockAt(x, y, minZ).setType(wallMat, false);
                world.getBlockAt(x, y, maxZ).setType(wallMat, false);
            }
            for (int z = minZ; z <= maxZ; z++) {
                world.getBlockAt(minX, y, z).setType(wallMat, false);
                world.getBlockAt(maxX, y, z).setType(wallMat, false);
            }
        }
        for (int y = FLOOR_Y; y <= ceilingY; y++) {
            world.getBlockAt(minX, y, minZ).setType(Material.DARK_OAK_LOG, false);
            world.getBlockAt(minX, y, maxZ).setType(Material.DARK_OAK_LOG, false);
            world.getBlockAt(maxX, y, minZ).setType(Material.DARK_OAK_LOG, false);
            world.getBlockAt(maxX, y, maxZ).setType(Material.DARK_OAK_LOG, false);
        }

        // Ceiling: glass lattice with wooden beams, so it still reads as "built" while mostly
        // showing the night sky through.
        for (int x = minX; x <= maxX; x++) {
            for (int z = minZ; z <= maxZ; z++) {
                boolean beam = ((x - minX) % 6 == 0) || ((z - minZ) % 6 == 0);
                world.getBlockAt(x, ceilingY, z).setType(beam ? Material.DARK_OAK_FENCE : Material.GLASS, false);
            }
        }

        // Hanging lanterns on a grid, for warm light without blocking the sky view.
        for (int ox = minX + 6; ox <= maxX - 6; ox += 12) {
            for (int oz = minZ + 6; oz <= maxZ - 6; oz += 12) {
                var block = world.getBlockAt(ox, ceilingY - 1, oz);
                block.setType(Material.LANTERN, false);
                BlockData data = block.getBlockData();
                if (data instanceof Lantern lantern) {
                    lantern.setHanging(true);
                    block.setBlockData(lantern, false);
                }
            }
        }

        // Campfire hearth at the true centre of the room.
        world.getBlockAt(CX, FLOOR_Y + 1, CZ).setType(Material.CAMPFIRE, false);
        placeStairFacing(world, CX + 2, FLOOR_Y + 1, CZ, Material.DARK_OAK_STAIRS, BlockFace.WEST);
        placeStairFacing(world, CX - 2, FLOOR_Y + 1, CZ, Material.DARK_OAK_STAIRS, BlockFace.EAST);
        placeStairFacing(world, CX, FLOOR_Y + 1, CZ + 2, Material.DARK_OAK_STAIRS, BlockFace.NORTH);
        placeStairFacing(world, CX, FLOOR_Y + 1, CZ - 2, Material.DARK_OAK_STAIRS, BlockFace.SOUTH);

        // Reading nook: bookshelves along the west wall.
        for (int z = CZ - 8; z <= CZ - 2; z++) {
            world.getBlockAt(minX + 1, FLOOR_Y + 1, z).setType(Material.BOOKSHELF, false);
            world.getBlockAt(minX + 1, FLOOR_Y + 2, z).setType(Material.BOOKSHELF, false);
        }
        world.getBlockAt(minX + 2, FLOOR_Y + 1, CZ - 5).setType(Material.POTTED_FERN, false);

        // A proper little bedroom corner in the north-west, since a maintenance stay should feel
        // like somewhere to actually rest, not just a waiting room.
        buildBedroomCorner(world, minX + 5, FLOOR_Y, minZ + 5);

        // Dining corner: table + benches near the campfire.
        buildDiningCorner(world, CX + 10, FLOOR_Y, CZ + 10);

        // A couple of potted plants for a lived-in feel.
        world.getBlockAt(maxX - 2, FLOOR_Y + 1, minZ + 2).setType(Material.POTTED_FERN, false);
        world.getBlockAt(maxX - 2, FLOOR_Y + 1, maxZ - 2).setType(Material.POTTED_FERN, false);

        placeSign(world, CX, FLOOR_Y + 2, CZ + HALF - 1,
                "Тех.обслуживание", "Выбери занятие", "у лестниц вокруг", "или отдохни у камина");
    }

    private void buildBedroomCorner(World world, int x, int y, int z) {
        fillBox(world, x - 2, y + 1, z - 2, x + 2, y + 1, z + 2, Material.DARK_OAK_PLANKS);
        var bedFoot = world.getBlockAt(x, y + 1, z);
        bedFoot.setType(Material.RED_BED, false);
        var bedHead = world.getBlockAt(x, y + 1, z + 1);
        bedHead.setType(Material.RED_BED, false);
        if (bedFoot.getBlockData() instanceof Bed bd) {
            bd.setPart(Bed.Part.FOOT);
            bedFoot.setBlockData(bd, false);
        }
        if (bedHead.getBlockData() instanceof Bed bd2) {
            bd2.setPart(Bed.Part.HEAD);
            bedHead.setBlockData(bd2, false);
        }
        world.getBlockAt(x - 2, y + 1, z).setType(Material.LANTERN, false);
        world.getBlockAt(x + 2, y + 1, z).setType(Material.BOOKSHELF, false);
    }

    private void buildDiningCorner(World world, int x, int y, int z) {
        world.getBlockAt(x, y + 1, z).setType(Material.CRAFTING_TABLE, false);
        placeStairFacing(world, x + 1, y + 1, z, Material.DARK_OAK_STAIRS, BlockFace.WEST);
        placeStairFacing(world, x - 1, y + 1, z, Material.DARK_OAK_STAIRS, BlockFace.EAST);
        placeStairFacing(world, x, y + 1, z + 1, Material.DARK_OAK_STAIRS, BlockFace.NORTH);
        placeStairFacing(world, x, y + 1, z - 1, Material.DARK_OAK_STAIRS, BlockFace.SOUTH);
        world.getBlockAt(x, y + 2, z).setType(Material.LANTERN, false);
    }
}
