package com.adminpanel.bridge.command;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Location;
import org.bukkit.command.Command;
import org.bukkit.command.CommandExecutor;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

public class MaintenanceCommand implements CommandExecutor {

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission("adminpanel.maintenance")) {
            sender.sendMessage(Component.text("У тебя нет прав на управление тех.обслуживанием.", NamedTextColor.RED));
            return true;
        }

        var maintenanceMode = AdminPanelBridge.get().getMaintenanceMode();

        try {
            if (args.length >= 1 && (args[0].equalsIgnoreCase("тп") || args[0].equalsIgnoreCase("tp"))) {
                if (!(sender instanceof Player player)) {
                    sender.sendMessage(Component.text("Телепорт в комнату доступен только игрокам.", NamedTextColor.RED));
                    return true;
                }
                maintenanceMode.ensureRoomBuilt();
                Location room = maintenanceMode.roomSpawn();
                if (room == null) {
                    sender.sendMessage(Component.text(
                            "Не получилось: мир 'maintenance_room' ещё не создан. Сначала выполни /mv create maintenance_room normal",
                            NamedTextColor.RED));
                    return true;
                }
                player.teleport(room);
                sender.sendMessage(Component.text(
                        "Телепортировал в комнату тех.обслуживания — можно редактировать. Вернуться: /back или /spawn.",
                        NamedTextColor.YELLOW));
                return true;
            }

            if (args.length >= 1 && (args[0].equalsIgnoreCase("войс") || args[0].equalsIgnoreCase("voice"))) {
                boolean nextVoice = !maintenanceMode.isVoiceEnabled();
                if (args.length >= 2) {
                    if (args[1].equalsIgnoreCase("on") || args[1].equalsIgnoreCase("вкл")) nextVoice = true;
                    else if (args[1].equalsIgnoreCase("off") || args[1].equalsIgnoreCase("выкл")) nextVoice = false;
                }
                maintenanceMode.setVoiceEnabled(nextVoice);
                sender.sendMessage(Component.text(
                        nextVoice ? "Войсчат в комнате тех.обслуживания включён." : "Войсчат в комнате тех.обслуживания выключен.",
                        nextVoice ? NamedTextColor.GREEN : NamedTextColor.RED
                ));
                return true;
            }

            boolean next = !maintenanceMode.isEnabled();
            if (args.length > 0) {
                if (args[0].equalsIgnoreCase("on") || args[0].equalsIgnoreCase("вкл")) next = true;
                else if (args[0].equalsIgnoreCase("off") || args[0].equalsIgnoreCase("выкл")) next = false;
            }
            maintenanceMode.setEnabled(next);
            sender.sendMessage(Component.text(
                    next ? "Тех.обслуживание включено." : "Тех.обслуживание выключено.",
                    next ? NamedTextColor.RED : NamedTextColor.GREEN
            ));
        } catch (Exception e) {
            AdminPanelBridge.get().getLogger().log(java.util.logging.Level.SEVERE,
                    "[MaintenanceCommand] failed to toggle maintenance mode", e);
            sender.sendMessage(Component.text(
                    "Не получилось переключить тех.обслуживание: " + e.getClass().getSimpleName()
                            + (e.getMessage() != null ? " (" + e.getMessage() + ")" : "")
                            + ". Подробности в логе сервера.",
                    NamedTextColor.RED));
        }
        return true;
    }
}
