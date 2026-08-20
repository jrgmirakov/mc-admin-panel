package com.adminpanel.bridge.command;

import org.bukkit.Bukkit;
import org.bukkit.World;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;

/** Console-only diagnostic: reports ground height + block type for a grid of columns, since
 *  vanilla's /data get block only works on block entities. Not player-facing. */
public class TerrainDebugCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (args.length < 5) {
            sender.sendMessage("usage: /тердебаг <world> <x1> <z1> <x2> <z2> [step]");
            return true;
        }
        World world = Bukkit.getWorld(args[0]);
        if (world == null) {
            sender.sendMessage("unknown world: " + args[0]);
            return true;
        }
        int x1 = Integer.parseInt(args[1]);
        int z1 = Integer.parseInt(args[2]);
        int x2 = Integer.parseInt(args[3]);
        int z2 = Integer.parseInt(args[4]);
        int step = args.length >= 6 ? Integer.parseInt(args[5]) : 5;
        int minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
        int minZ = Math.min(z1, z2), maxZ = Math.max(z1, z2);

        for (int x = minX; x <= maxX; x += step) {
            for (int z = minZ; z <= maxZ; z += step) {
                int y = world.getHighestBlockYAt(x, z);
                String type = world.getBlockAt(x, y, z).getType().name();
                sender.sendMessage("(" + x + "," + z + ") groundY=" + y + " top=" + type);
            }
        }
        return true;
    }
}
