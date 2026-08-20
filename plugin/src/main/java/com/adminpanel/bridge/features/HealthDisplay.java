package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.scoreboard.Criteria;
import org.bukkit.scoreboard.DisplaySlot;
import org.bukkit.scoreboard.Objective;
import org.bukkit.scoreboard.RenderType;
import org.bukkit.scoreboard.Scoreboard;

/** Shows each player's current health as a number of hearts below their nametag, server-wide. */
public class HealthDisplay {

    private static final String OBJECTIVE_NAME = "adminpanel_hp";

    private final AdminPanelBridge plugin;
    private boolean enabled;

    public HealthDisplay(AdminPanelBridge plugin) {
        this.plugin = plugin;
        this.enabled = plugin.getConfig().getBoolean("features.health-display", true);
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void apply() {
        Scoreboard board = Bukkit.getScoreboardManager().getMainScoreboard();
        Objective existing = board.getObjective(OBJECTIVE_NAME);
        if (enabled) {
            Objective obj = existing != null
                    ? existing
                    : board.registerNewObjective(OBJECTIVE_NAME, Criteria.HEALTH, Component.text("HP"));
            obj.setRenderType(RenderType.HEARTS);
            obj.setDisplaySlot(DisplaySlot.BELOW_NAME);
        } else if (existing != null) {
            existing.unregister();
        }
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
        plugin.getConfig().set("features.health-display", enabled);
        plugin.saveConfig();
        apply();
    }
}
