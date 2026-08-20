package com.adminpanel.bridge.command;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.event.HoverEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

public class PanelCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission("adminpanel.use")) {
            sender.sendMessage(Component.text("У тебя нет прав на открытие админ-панели.", NamedTextColor.RED));
            return true;
        }

        AdminPanelBridge plugin = AdminPanelBridge.get();
        String baseUrl = plugin.getConfig().getString("panel.base-url", "http://localhost:5173");

        String url;
        if (sender instanceof Player player) {
            String token = plugin.getTokenManager().mintLaunchToken(player.getUniqueId(), player.getName());
            url = baseUrl + "?launch=" + token;
        } else {
            url = baseUrl;
        }

        Component link = Component.text("[ Открыть админ-панель ]", NamedTextColor.GREEN)
                .decorate(TextDecoration.BOLD)
                .clickEvent(ClickEvent.openUrl(url))
                .hoverEvent(HoverEvent.showText(Component.text("Нажми, чтобы открыть панель в браузере")));

        sender.sendMessage(link);
        return true;
    }
}
