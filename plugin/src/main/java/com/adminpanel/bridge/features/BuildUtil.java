package com.adminpanel.bridge.features;

import org.bukkit.Material;
import org.bukkit.World;
import org.bukkit.block.data.BlockData;
import org.bukkit.block.data.Directional;

/** Small procedural block-placement helpers shared by the hub builders (no WorldEdit dependency). */
public final class BuildUtil {

    private BuildUtil() {}

    public static void fillBox(World world, int x1, int y1, int z1, int x2, int y2, int z2, Material material) {
        int minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
        int minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
        int minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);
        for (int x = minX; x <= maxX; x++) {
            for (int y = minY; y <= maxY; y++) {
                for (int z = minZ; z <= maxZ; z++) {
                    world.getBlockAt(x, y, z).setType(material, false);
                }
            }
        }
    }

    /** Fills only the outer shell of the box, leaving the interior untouched. */
    public static void hollowBox(World world, int x1, int y1, int z1, int x2, int y2, int z2, Material material) {
        int minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
        int minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
        int minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);
        for (int x = minX; x <= maxX; x++) {
            for (int y = minY; y <= maxY; y++) {
                for (int z = minZ; z <= maxZ; z++) {
                    boolean shell = x == minX || x == maxX || y == minY || y == maxY || z == minZ || z == maxZ;
                    if (shell) world.getBlockAt(x, y, z).setType(material, false);
                }
            }
        }
    }

    public static void placeStairFacing(World world, int x, int y, int z, Material stairMaterial, org.bukkit.block.BlockFace facing) {
        var block = world.getBlockAt(x, y, z);
        block.setType(stairMaterial, false);
        BlockData data = block.getBlockData();
        if (data instanceof Directional directional) {
            directional.setFacing(facing);
            block.setBlockData(directional, false);
        }
    }

    public static void placeSign(World world, int x, int y, int z, String... lines) {
        try {
            var block = world.getBlockAt(x, y, z);
            block.setType(Material.OAK_SIGN, false);
            if (block.getState() instanceof org.bukkit.block.Sign sign) {
                var side = sign.getSide(org.bukkit.block.sign.Side.FRONT);
                for (int i = 0; i < lines.length && i < 4; i++) {
                    side.line(i, net.kyori.adventure.text.Component.text(lines[i]));
                }
                sign.update(true, false);
            }
        } catch (Exception ignored) {
            // decorative only - never worth failing a build over
        }
    }
}
