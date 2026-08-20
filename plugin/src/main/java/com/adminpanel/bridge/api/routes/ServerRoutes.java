package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.Sync;
import io.javalin.Javalin;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.World;

import java.util.Map;

public class ServerRoutes {

    private static final long SHUTDOWN_WARNING_TICKS = 200L; // 10s

    private final AdminPanelBridge plugin;

    public ServerRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {
        // Responds first, then warns players in chat and shuts down 10s later so nobody gets
        // yanked off the server without notice. Vanilla's own autosave only runs every few
        // minutes, so a restart triggered right after someone built/moved/picked something up
        // could otherwise roll them back to that last autosave - explicitly saving both the
        // moment a restart is requested AND again right before the actual shutdown closes that
        // gap, so a deliberate restart from the panel never loses progress.
        app.post("/api/server/stop", ctx -> {
            ctx.result(Json.toJson(Map.of("ok", true))).contentType("application/json");
            Bukkit.getScheduler().runTask(plugin, () -> {
                Bukkit.broadcast(Component.text("⚠ Сервер перезапустится через 10 секунд!", NamedTextColor.YELLOW, TextDecoration.BOLD));
                saveEverything();
            });
            Bukkit.getScheduler().runTaskLater(plugin, () -> {
                saveEverything();
                Bukkit.shutdown();
            }, SHUTDOWN_WARNING_TICKS);
        });

        // Flushes players + all worlds to disk so a filesystem backup taken right after this is consistent.
        app.post("/api/server/save-all", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            saveEverything();
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));
    }

    private void saveEverything() {
        Bukkit.savePlayers();
        for (World w : Bukkit.getWorlds()) {
            w.save();
        }
    }
}
