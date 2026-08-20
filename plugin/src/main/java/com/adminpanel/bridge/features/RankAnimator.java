package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.TextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitTask;

/**
 * A LuckPerms prefix embedded in chat is sent once and can't change after the fact - real
 * "shimmering" animation only makes sense somewhere the server can keep re-rendering it, which
 * the tab list (player-list pane) is and a chat line isn't. This repaints the "создатель" group's
 * tab-list name every few ticks with a slowly rotating rainbow hue per letter.
 */
public class RankAnimator {

    private static final String ANIMATED_GROUP = "создатель";

    private final AdminPanelBridge plugin;
    private BukkitTask task;

    public RankAnimator(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void start() {
        task = Bukkit.getScheduler().runTaskTimer(plugin, this::tick, 0L, 4L);
    }

    public void stop() {
        if (task != null) task.cancel();
    }

    private void tick() {
        var luckPerms = plugin.getLuckPermsHook();
        if (!luckPerms.isPresent()) return;
        long now = System.currentTimeMillis();
        for (Player player : Bukkit.getOnlinePlayers()) {
            if (!luckPerms.getUserGroups(player.getUniqueId()).contains(ANIMATED_GROUP)) continue;
            Component name = rainbow("Создатель", now)
                    .append(Component.text(" " + player.getName()));
            player.playerListName(name);
        }
    }

    private Component rainbow(String text, long timeMs) {
        Component result = Component.empty();
        double cycleSpeed = 0.0012;
        for (int i = 0; i < text.length(); i++) {
            float hue = (float) (((timeMs * cycleSpeed) + i * 0.11) % 1.0);
            java.awt.Color rgb = java.awt.Color.getHSBColor(hue, 0.8f, 1f);
            TextColor color = TextColor.color(rgb.getRed(), rgb.getGreen(), rgb.getBlue());
            result = result.append(Component.text(String.valueOf(text.charAt(i)), color)
                    .decoration(TextDecoration.BOLD, true));
        }
        return result;
    }
}
