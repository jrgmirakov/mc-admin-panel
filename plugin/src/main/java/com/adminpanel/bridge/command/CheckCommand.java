package com.adminpanel.bridge.command;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

public class CheckCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission("adminpanel.check")) {
            sender.sendMessage(Component.text("У тебя нет прав на эту команду.", NamedTextColor.RED));
            return true;
        }
        if (args.length < 1) {
            sender.sendMessage(Component.text("Использование: /check <игрок>", NamedTextColor.RED));
            return true;
        }

        Player target = Bukkit.getPlayerExact(args[0]);
        if (target == null) {
            sender.sendMessage(Component.text("Игрок не найден или не в сети.", NamedTextColor.RED));
            return true;
        }

        var checkMode = AdminPanelBridge.get().getCheckMode();
        try {
            boolean wasInCheck = checkMode.isInCheck(target);
            checkMode.toggle(target, sender);
            if (wasInCheck) {
                sender.sendMessage(Component.text(target.getName() + " возвращён обратно.", NamedTextColor.GREEN));
                target.sendMessage(Component.text("Тебя вернули обратно.", NamedTextColor.GREEN));
            } else {
                sender.sendMessage(Component.text(target.getName() + " отправлен в мир проверки.", NamedTextColor.YELLOW));
                target.sendMessage(Component.text("Тебя перенесли в мир проверки.", NamedTextColor.YELLOW));
            }
        } catch (Exception e) {
            AdminPanelBridge.get().getLogger().log(java.util.logging.Level.SEVERE,
                    "[CheckCommand] failed to toggle check world for " + target.getName(), e);
            sender.sendMessage(Component.text(
                    "Не получилось: " + e.getClass().getSimpleName()
                            + (e.getMessage() != null ? " (" + e.getMessage() + ")" : "")
                            + ". Подробности в логе сервера.",
                    NamedTextColor.RED));
        }
        return true;
    }
}
