package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.DdosProtection;
import net.kyori.adventure.text.Component;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.player.AsyncPlayerPreLoginEvent;

public class DdosListener implements Listener {

    private final DdosProtection ddosProtection;

    public DdosListener(DdosProtection ddosProtection) {
        this.ddosProtection = ddosProtection;
    }

    @EventHandler(priority = EventPriority.LOWEST)
    public void onPreLogin(AsyncPlayerPreLoginEvent event) {
        String ip = event.getAddress().getHostAddress();
        if (ddosProtection.shouldReject(ip)) {
            event.disallow(
                    AsyncPlayerPreLoginEvent.Result.KICK_OTHER,
                    Component.text("Слишком много попыток подключения. Подожди немного.")
            );
        }
    }
}
