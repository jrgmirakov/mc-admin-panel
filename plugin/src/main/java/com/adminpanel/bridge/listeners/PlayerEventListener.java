package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.ws.WsHub;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;

public class PlayerEventListener implements Listener {

    private final WsHub wsHub;

    public PlayerEventListener(WsHub wsHub) {
        this.wsHub = wsHub;
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        wsHub.broadcastPlayerEvent("join", event.getPlayer().getName());
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        wsHub.broadcastPlayerEvent("quit", event.getPlayer().getName());
    }
}
