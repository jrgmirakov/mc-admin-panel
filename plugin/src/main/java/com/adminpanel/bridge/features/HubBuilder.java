package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.BlockFace;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Villager;
import org.bukkit.persistence.PersistentDataType;

import java.util.Random;

import static com.adminpanel.bridge.features.BuildUtil.*;

/**
 * Builds the entertainment hub around the maintenance room: four staircases down to themed
 * nooks (PVP / parkour / tour / fishing), each with an NPC that launches the actual activity,
 * which lives far away from the hub so it doesn't crowd the cozy campfire room. Runs once,
 * guarded by maintenance.hub-built, the same way MaintenanceMode guards the room itself.
 *
 * The world is a true void (see MaintenanceMode.ensureWorldExists), so there's nothing anywhere
 * except what gets explicitly built here - no generated terrain to fall into or wander off to.
 */
public class HubBuilder {

    private static final int HUB_Y = MaintenanceMode.FLOOR_Y;
    private static final int HALF = MaintenanceMode.HALF;
    private static final int NOOK_Y = HUB_Y - 6;
    private static final int NOOK_DIST = HALF + 14; // how far past the hub wall each nook sits

    // Remote activity locations, far enough apart that nothing overlaps.
    private static final int ARENA_X = 700, ARENA_Z = 0, ARENA_Y = 240;
    private static final int PARKOUR_X = -700, PARKOUR_Z = 0, PARKOUR_Y = 241;
    private static final int FISH_X = 0, FISH_Z = -900, FISH_Y = 240;
    private static final int BEACH_X = 0, BEACH_Z = 900, TOUR_Y = 241;
    private static final int FOREST_X = 900, FOREST_Z = 900;
    private static final int MOUNTAIN_X = -900, MOUNTAIN_Z = 900;
    private static final int LIBRARY_X = 900, LIBRARY_Z = -900;

    public static void build(AdminPanelBridge plugin) {
        World world = Bukkit.getWorld(MaintenanceMode.ROOM_WORLD);
        if (world == null) return;
        if (plugin.getConfig().getBoolean("maintenance.hub-built", false)) return;

        buildPvpNook(world);
        buildParkourNook(world);
        buildTourNook(world);
        buildFishingNook(world);
        buildWarningBanner(world);

        buildArena(world);
        buildParkourCourse(world);
        buildFishingSpot(world);
        buildTourBeach(world);
        buildTourForest(world);
        buildTourMountain(world);
        buildTourLibrary(world);

        plugin.getConfig().set("maintenance.hub-built", true);
        plugin.saveConfig();
    }

    // ---------- doorways + corridors out of the hub ----------
    // Each corridor is a straight, explicit staircase (2 blocks wide, descending 1 block per
    // step) so there's no ambiguity about facing or missing steps.

    private static void carveDoor(World world, int x1, int z1, int x2, int z2) {
        for (int y = HUB_Y + 1; y <= HUB_Y + 3; y++) {
            fillBox(world, x1, y, z1, x2, y, z2, Material.AIR);
        }
    }

    private static void corridorNorth(World world, Material stairMat) {
        carveDoor(world, -1, -HALF, 0, -HALF);
        int y = HUB_Y;
        for (int step = 1; step <= 6; step++) {
            int z = -HALF - step;
            y = HUB_Y - step;
            fillBox(world, -1, y + 1, z, 0, y + 3, z, Material.AIR);
            placeStairFacing(world, -1, y, z, stairMat, BlockFace.SOUTH);
            placeStairFacing(world, 0, y, z, stairMat, BlockFace.SOUTH);
        }
    }

    private static void corridorSouth(World world, Material stairMat) {
        carveDoor(world, -1, HALF, 0, HALF);
        int y = HUB_Y;
        for (int step = 1; step <= 6; step++) {
            int z = HALF + step;
            y = HUB_Y - step;
            fillBox(world, -1, y + 1, z, 0, y + 3, z, Material.AIR);
            placeStairFacing(world, -1, y, z, stairMat, BlockFace.NORTH);
            placeStairFacing(world, 0, y, z, stairMat, BlockFace.NORTH);
        }
    }

    private static void corridorEast(World world, Material stairMat) {
        carveDoor(world, HALF, -1, HALF, 0);
        int y = HUB_Y;
        for (int step = 1; step <= 6; step++) {
            int x = HALF + step;
            y = HUB_Y - step;
            fillBox(world, x, y + 1, -1, x, y + 3, 0, Material.AIR);
            placeStairFacing(world, x, y, -1, stairMat, BlockFace.WEST);
            placeStairFacing(world, x, y, 0, stairMat, BlockFace.WEST);
        }
    }

    private static void corridorWest(World world, Material stairMat, int z1, int z2) {
        carveDoor(world, -HALF, z1, -HALF, z2);
        int y = HUB_Y;
        for (int step = 1; step <= 6; step++) {
            int x = -HALF - step;
            y = HUB_Y - step;
            fillBox(world, x, y + 1, z1, x, y + 3, z2, Material.AIR);
            placeStairFacing(world, x, y, z1, stairMat, BlockFace.EAST);
            placeStairFacing(world, x, y, z2, stairMat, BlockFace.EAST);
        }
    }

    // ---------- PVP nook ----------

    private static void buildPvpNook(World world) {
        corridorNorth(world, Material.BLACKSTONE_STAIRS);
        int cx = 0, cz = -NOOK_DIST, y = NOOK_Y;
        hollowBox(world, cx - 5, y, cz - 5, cx + 5, y + 6, cz + 5, Material.POLISHED_BLACKSTONE_BRICKS);
        fillBox(world, cx - 4, y, cz - 4, cx + 4, y, cz + 4, Material.RED_CONCRETE);
        fillBox(world, cx - 5, y + 1, cz - 5, cx + 5, y + 6, cz + 5, Material.AIR);
        world.getBlockAt(cx, y + 4, cz).setType(Material.LANTERN, false);
        world.getBlockAt(cx - 4, y + 3, cz - 4).setType(Material.LANTERN, false);
        world.getBlockAt(cx + 4, y + 3, cz - 4).setType(Material.LANTERN, false);
        placeSign(world, cx, y + 2, cz + 5, "Арена PVP", "Выбери кит у бойца", "и бейся честно!");
        spawnNpc(world, new Location(world, cx + 2.5, y + 1, cz - 3.5), "§c§lБоец", "PVP_MENU");
    }

    // ---------- Parkour nook ----------

    private static void buildParkourNook(World world) {
        corridorSouth(world, Material.MOSSY_COBBLESTONE_STAIRS);
        int cx = 0, cz = NOOK_DIST, y = NOOK_Y;
        hollowBox(world, cx - 5, y, cz - 5, cx + 5, y + 6, cz + 5, Material.MOSSY_STONE_BRICKS);
        fillBox(world, cx - 4, y, cz - 4, cx + 4, y, cz + 4, Material.MOSS_BLOCK);
        fillBox(world, cx - 5, y + 1, cz - 5, cx + 5, y + 6, cz + 5, Material.AIR);
        world.getBlockAt(cx, y + 4, cz).setType(Material.LANTERN, false);
        placeSign(world, cx, y + 2, cz - 5, "Паркур", "Полегче теперь -", "прыжки по 1 блоку!");
        spawnNpc(world, new Location(world, cx - 2.5, y + 1, cz + 3.5), "§a§lПроводник", "PARKOUR_START");
    }

    // ---------- Tour nook ----------

    private static void buildTourNook(World world) {
        corridorEast(world, Material.QUARTZ_STAIRS);
        int cx = NOOK_DIST, cz = 0, y = NOOK_Y;
        hollowBox(world, cx - 5, y, cz - 5, cx + 5, y + 6, cz + 5, Material.QUARTZ_BLOCK);
        fillBox(world, cx - 4, y, cz - 4, cx + 4, y, cz + 4, Material.LIGHT_BLUE_CONCRETE);
        fillBox(world, cx - 5, y + 1, cz - 5, cx + 5, y + 6, cz + 5, Material.AIR);
        world.getBlockAt(cx, y + 4, cz).setType(Material.SEA_LANTERN, false);
        placeSign(world, cx - 5, y + 2, cz, "Путешествие", "Выбери место", "у экскурсовода");
        spawnNpc(world, new Location(world, cx - 3.5, y + 1, cz + 2.5), "§b§lЭкскурсовод", "TOUR_MENU");
    }

    // ---------- Fishing nook ----------

    private static void buildFishingNook(World world) {
        corridorWest(world, Material.SPRUCE_STAIRS, 18, 19);
        int cx = -NOOK_DIST, cz = 18, y = NOOK_Y;
        hollowBox(world, cx - 5, y, cz - 5, cx + 5, y + 6, cz + 5, Material.SPRUCE_PLANKS);
        fillBox(world, cx - 4, y, cz - 4, cx + 4, y, cz + 4, Material.BLUE_CONCRETE);
        fillBox(world, cx - 5, y + 1, cz - 5, cx + 5, y + 6, cz + 5, Material.AIR);
        world.getBlockAt(cx, y + 4, cz).setType(Material.LANTERN, false);
        placeSign(world, cx, y + 2, cz + 5, "Рыбалка", "Тихий уголок", "для отдыха");
        spawnNpc(world, new Location(world, cx + 2.5, y + 1, cz - 2.5), "§9§lРыбак", "FISHING_START");
    }

    // ---------- warning banner ----------

    private static void buildWarningBanner(World world) {
        var display = world.spawn(new Location(world, 0.5, HUB_Y + 9.5, MaintenanceMode.CZ + MaintenanceMode.HALF - 9.0),
                org.bukkit.entity.TextDisplay.class, td -> {
                    td.text(Component.text("СЕРВЕР НА ТЕХ.ОБСЛУЖИВАНИИ", NamedTextColor.RED)
                            .decoration(TextDecoration.BOLD, true)
                            .appendNewline()
                            .append(Component.text("Это меню ожидания — выбери занятие", NamedTextColor.GRAY)
                                    .decoration(TextDecoration.BOLD, false)));
                    td.setBillboard(org.bukkit.entity.Display.Billboard.CENTER);
                    td.setPersistent(true);
                });
        display.setInvulnerable(true);
    }

    // ---------- PVP arena ----------

    private static void buildArena(World world) {
        int x = ARENA_X, z = ARENA_Z, y = ARENA_Y;
        fillBox(world, x - 18, y - 1, z - 18, x + 18, y - 1, z + 18, Material.STONE);
        fillBox(world, x - 16, y, z - 16, x + 16, y, z + 16, Material.SMOOTH_STONE);
        for (int[] p : new int[][]{{x - 8, z - 8}, {x + 8, z - 8}, {x - 8, z + 8}, {x + 8, z + 8}, {x, z}}) {
            fillBox(world, p[0], y + 1, p[1], p[0], y + 4, p[1], Material.CHISELED_STONE_BRICKS);
        }
        hollowBox(world, x - 17, y, z - 17, x + 17, y + 12, z + 17, Material.IRON_BARS);
        fillBox(world, x - 16, y, z - 16, x + 16, y + 12, z + 16, Material.AIR);
        fillBox(world, x - 16, y, z - 16, x + 16, y, z + 16, Material.SMOOTH_STONE);
        for (int[] p : new int[][]{{x - 8, z - 8}, {x + 8, z - 8}, {x - 8, z + 8}, {x + 8, z + 8}}) {
            fillBox(world, p[0], y + 1, p[1], p[0], y + 4, p[1], Material.CHISELED_STONE_BRICKS);
        }
        placeSign(world, x, y + 1, z - 17, "Арена", "Табличка ниже -", "домой (кит заберём)");
        spawnNpc(world, new Location(world, x + 0.5, y + 1, z - 15.5), "§7§lВыход", "LEAVE_ARENA");
    }

    // ---------- parkour ----------

    private static void buildParkourCourse(World world) {
        int x = PARKOUR_X, z = PARKOUR_Z, y = PARKOUR_Y;
        fillBox(world, x - 3, y - 1, z - 3, x + 3, y - 1, z + 3, Material.EMERALD_BLOCK);
        placeSign(world, x, y, z - 4, "Паркур", "Старт!", "Прыгай вперёд");

        // Easy mode: every step is a single block away and one block higher - a normal walking
        // jump, no sprint-jump timing required.
        int cx = x, cy = y, cz = z;
        Random rnd = new Random(1234);
        for (int i = 0; i < 24; i++) {
            cz += 1;
            cy += 1;
            if (i % 3 == 2) cx += (rnd.nextBoolean() ? 1 : -1);
            Material step = (i % 5 == 4) ? Material.GLOWSTONE : Material.QUARTZ_BLOCK;
            world.getBlockAt(cx, cy - 1, cz).setType(step, false);
        }
        // Reward platform at the end.
        fillBox(world, cx - 2, cy - 1, cz - 2, cx + 2, cy - 1, cz + 2, Material.GOLD_BLOCK);
        placeSign(world, cx, cy, cz + 2, "Поздравляю!", "Ты дошёл", "до конца");
        spawnNpc(world, new Location(world, cx + 0.5, cy, cz - 1.5), "§7§lВыход", "GO_HOME");
    }

    public static Location parkourStart(AdminPanelBridge plugin) {
        return spot(PARKOUR_X, PARKOUR_Y, PARKOUR_Z);
    }

    public static Location arenaSpawn(AdminPanelBridge plugin) {
        return spot(ARENA_X, ARENA_Y, ARENA_Z);
    }

    // ---------- fishing ----------

    private static void buildFishingSpot(World world) {
        int x = FISH_X, z = FISH_Z, y = FISH_Y;
        fillBox(world, x - 14, y - 1, z - 14, x + 14, y - 1, z + 14, Material.WATER);
        fillBox(world, x - 14, y, z - 14, x + 14, y + 5, z + 14, Material.AIR);
        fillBox(world, x - 3, y - 1, z + 8, x + 3, y - 1, z + 12, Material.OAK_PLANKS);
        for (int dx = -3; dx <= 3; dx++) {
            world.getBlockAt(x + dx, y - 1, z + 12).setType(Material.OAK_FENCE, false);
        }
        world.getBlockAt(x, y, z + 12).setType(Material.LANTERN, false);
        placeSign(world, x - 2, y, z + 12, "Рыбалка", "", "Табличка -> домой");
        spawnNpc(world, new Location(world, x - 2.5, y - 1, z + 10.5), "§7§lВыход", "GO_HOME");
    }

    public static Location fishingSpot(AdminPanelBridge plugin) {
        World world = Bukkit.getWorld(MaintenanceMode.ROOM_WORLD);
        if (world == null) return null;
        return new Location(world, FISH_X + 0.5, FISH_Y, FISH_Z + 9.5);
    }

    // ---------- atmospheric tour stops ----------

    private static void buildTourBeach(World world) {
        int x = BEACH_X, z = BEACH_Z, y = TOUR_Y;
        fillBox(world, x - 18, y - 1, z - 18, x + 18, y - 1, z + 18, Material.WATER);
        fillBox(world, x - 18, y - 1, z - 4, x + 18, y - 1, z + 18, Material.SAND);
        fillBox(world, x - 18, y, z - 4, x + 18, y + 6, z + 18, Material.AIR);
        Random rnd = new Random(99);
        for (int i = 0; i < 5; i++) {
            int tx = x - 14 + rnd.nextInt(28);
            int tz = z + 2 + rnd.nextInt(12);
            fillBox(world, tx, y, tz, tx, y + 4, tz, Material.JUNGLE_LOG);
            fillBox(world, tx - 1, y + 4, tz - 1, tx + 1, y + 5, tz + 1, Material.JUNGLE_LEAVES);
        }
        placeStairFacing(world, x, y, z + 12, Material.JUNGLE_STAIRS, BlockFace.NORTH);
        placeStairFacing(world, x + 1, y, z + 12, Material.JUNGLE_STAIRS, BlockFace.NORTH);
        world.getBlockAt(x, y + 1, z + 9).setType(Material.CAMPFIRE, false);
        placeSign(world, x - 2, y + 1, z + 14, "Пляж", "", "Табличка -> домой");
        spawnNpc(world, new Location(world, x - 2.5, y, z + 14.5), "§7§lВыход", "GO_HOME");
    }

    private static void buildTourForest(World world) {
        int x = FOREST_X, z = FOREST_Z, y = TOUR_Y;
        fillBox(world, x - 18, y - 1, z - 18, x + 18, y - 1, z + 18, Material.GRASS_BLOCK);
        fillBox(world, x - 18, y, z - 18, x + 18, y + 8, z + 18, Material.AIR);
        Random rnd = new Random(4321);
        for (int i = 0; i < 16; i++) {
            int tx = x - 15 + rnd.nextInt(30);
            int tz = z - 15 + rnd.nextInt(30);
            if (Math.abs(tx - x) < 3 && Math.abs(tz - z) < 3) continue;
            fillBox(world, tx, y, tz, tx, y + 4, tz, Material.DARK_OAK_LOG);
            fillBox(world, tx - 2, y + 4, tz - 2, tx + 2, y + 5, tz + 2, Material.DARK_OAK_LEAVES);
            if (i % 3 == 0) world.getBlockAt(tx + 1, y, tz).setType(Material.LANTERN, false);
        }
        placeStairFacing(world, x, y, z, Material.DARK_OAK_STAIRS, BlockFace.SOUTH);
        placeSign(world, x, y + 1, z - 1, "Ночной лес", "", "Табличка -> домой");
        spawnNpc(world, new Location(world, x + 1.5, y, z + 0.5), "§7§lВыход", "GO_HOME");
    }

    private static void buildTourMountain(World world) {
        int x = MOUNTAIN_X, z = MOUNTAIN_Z, y = TOUR_Y;
        fillBox(world, x - 18, y - 1, z - 18, x + 18, y - 1, z + 18, Material.SNOW_BLOCK);
        fillBox(world, x - 18, y, z - 18, x + 18, y + 12, z + 18, Material.AIR);
        for (int r = 0; r < 12; r++) {
            fillBox(world, x - 18, y - 1, z - 18 + r, x + 18, y - 1 + r, z - 18 + r, Material.STONE);
            fillBox(world, x - 18, y - 1 + r, z - 18 + r, x + 18, y + 12, z - 18 + r, Material.SNOW_BLOCK);
        }
        fillBox(world, x - 3, y, z + 8, x + 3, y, z + 13, Material.SPRUCE_PLANKS);
        for (int i = -3; i <= 3; i += 6) {
            placeStairFacing(world, x + i, y, z + 13, Material.SPRUCE_STAIRS, BlockFace.SOUTH);
        }
        placeSign(world, x - 4, y + 1, z + 11, "Смотровая", "", "Табличка -> домой");
        spawnNpc(world, new Location(world, x - 3.5, y, z + 11.5), "§7§lВыход", "GO_HOME");
    }

    private static void buildTourLibrary(World world) {
        int x = LIBRARY_X, z = LIBRARY_Z, y = TOUR_Y;
        hollowBox(world, x - 10, y, z - 10, x + 10, y + 7, z + 10, Material.DARK_OAK_PLANKS);
        fillBox(world, x - 9, y + 1, z - 9, x + 9, y + 6, z + 9, Material.AIR);
        fillBox(world, x - 9, y, z - 9, x + 9, y, z + 9, Material.RED_CARPET);
        for (int side = -9; side <= 9; side += 2) {
            world.getBlockAt(x + side, y + 1, z - 9).setType(Material.BOOKSHELF, false);
            world.getBlockAt(x + side, y + 2, z - 9).setType(Material.BOOKSHELF, false);
            world.getBlockAt(x + side, y + 1, z + 9).setType(Material.BOOKSHELF, false);
            world.getBlockAt(x + side, y + 2, z + 9).setType(Material.BOOKSHELF, false);
        }
        world.getBlockAt(x, y + 1, z).setType(Material.CAMPFIRE, false);
        world.getBlockAt(x, y + 6, z).setType(Material.GLOWSTONE, false);
        placeSign(world, x - 9, y + 2, z, "Библиотека", "", "Табличка -> домой");
        spawnNpc(world, new Location(world, x - 6.5, y, z + 1.5), "§7§lВыход", "GO_HOME");
    }

    public static Location tourBeach(AdminPanelBridge plugin) { return spot(BEACH_X, TOUR_Y, BEACH_Z); }
    public static Location tourForest(AdminPanelBridge plugin) { return spot(FOREST_X, TOUR_Y, FOREST_Z); }
    public static Location tourMountain(AdminPanelBridge plugin) { return spot(MOUNTAIN_X, TOUR_Y, MOUNTAIN_Z); }
    public static Location tourLibrary(AdminPanelBridge plugin) { return spot(LIBRARY_X, TOUR_Y, LIBRARY_Z); }

    private static Location spot(int x, int y, int z) {
        World world = Bukkit.getWorld(MaintenanceMode.ROOM_WORLD);
        if (world == null) return null;
        return new Location(world, x + 0.5, y + 1, z + 0.5);
    }

    // ---------- NPCs ----------

    private static void spawnNpc(World world, Location loc, String legacyName, String action) {
        LivingEntity npc = (LivingEntity) world.spawnEntity(loc, EntityType.VILLAGER);
        if (npc instanceof Villager villager) {
            villager.setProfession(Villager.Profession.NONE);
            villager.setVillagerType(Villager.Type.PLAINS);
        }
        npc.setAI(false);
        npc.setInvulnerable(true);
        npc.setSilent(true);
        npc.setPersistent(true);
        npc.setCollidable(false);
        npc.setCanPickupItems(false);
        npc.setRemoveWhenFarAway(false);
        npc.customName(legacyComponent(legacyName));
        npc.setCustomNameVisible(true);
        npc.getPersistentDataContainer().set(HubManager.ACTION_KEY, PersistentDataType.STRING, action);
    }

    private static Component legacyComponent(String legacyText) {
        return net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer.legacySection()
                .deserialize(legacyText)
                .decoration(TextDecoration.ITALIC, false);
    }
}
