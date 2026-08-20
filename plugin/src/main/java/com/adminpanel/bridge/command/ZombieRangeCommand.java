package com.adminpanel.bridge.command;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;

public class ZombieRangeCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        var range = AdminPanelBridge.get().getZombieRange();

        if (args.length == 0) {
            sender.sendMessage(Component.text(
                    "Использование: /тир создать <имя> <мир> <x1> <z1> <x2> <z2> [y] | /тир убрать <имя> | /тир список | /тир рекорды",
                    NamedTextColor.YELLOW));
            return true;
        }

        if (args[0].equalsIgnoreCase("рекорды")) {
            range.sendLeaderboard(sender);
            return true;
        }

        if (args[0].equalsIgnoreCase("список")) {
            var names = range.laneNames();
            sender.sendMessage(Component.text(
                    names.isEmpty() ? "Дорожек пока нет." : "Дорожки: " + String.join(", ", names),
                    NamedTextColor.AQUA));
            return true;
        }

        if (!sender.hasPermission("adminpanel.admin")) {
            sender.sendMessage(Component.text("Нет прав.", NamedTextColor.RED));
            return true;
        }

        if (args[0].equalsIgnoreCase("создать")) {
            if (args.length < 7) {
                sender.sendMessage(Component.text("Использование: /тир создать <имя> <мир> <x1> <z1> <x2> <z2> [y]", NamedTextColor.RED));
                return true;
            }
            String world = args[2];
            if (org.bukkit.Bukkit.getWorld(world) == null) {
                String available = org.bukkit.Bukkit.getWorlds().stream().map(w -> w.getName())
                        .reduce((a, b) -> a + ", " + b).orElse("(нет миров?)");
                sender.sendMessage(Component.text("Мир \"" + world + "\" не найден. Доступные миры: " + available, NamedTextColor.RED));
                return true;
            }
            try {
                String name = args[1];
                int x1 = Integer.parseInt(args[3]);
                int z1 = Integer.parseInt(args[4]);
                int x2 = Integer.parseInt(args[5]);
                int z2 = Integer.parseInt(args[6]);
                Integer y = args.length >= 8 ? Integer.parseInt(args[7]) : null;
                range.createLane(name, world, x1, z1, x2, z2, y);
                sender.sendMessage(Component.text("Дорожка \"" + name + "\" создана" + (y != null ? " на Y=" + y : " (высота по рельефу)")
                        + ": зомби пошёл патрулировать.", NamedTextColor.GREEN));
            } catch (NumberFormatException e) {
                sender.sendMessage(Component.text("Координаты и Y должны быть целыми числами.", NamedTextColor.RED));
            }
            return true;
        }

        if (args[0].equalsIgnoreCase("убрать")) {
            if (args.length < 2) {
                sender.sendMessage(Component.text("Использование: /тир убрать <имя>", NamedTextColor.RED));
                return true;
            }
            boolean removed = range.removeLane(args[1]);
            sender.sendMessage(Component.text(removed ? "Дорожка убрана." : "Такой дорожки нет.",
                    removed ? NamedTextColor.GREEN : NamedTextColor.RED));
            return true;
        }

        sender.sendMessage(Component.text("Неизвестная команда. /тир для справки.", NamedTextColor.RED));
        return true;
    }
}
