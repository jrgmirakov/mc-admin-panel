package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.Sync;
import io.javalin.Javalin;
import io.javalin.http.HttpStatus;
import net.kyori.adventure.text.Component;
import org.bukkit.BanList;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.OfflinePlayer;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.PlayerInventory;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@SuppressWarnings("deprecation")
public class PlayerRoutes {

    private final AdminPanelBridge plugin;

    public PlayerRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {

        app.get("/api/players/lists", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            List<Map<String, Object>> banned = new ArrayList<>();
            for (org.bukkit.BanEntry<?> entry : Bukkit.getBanList(BanList.Type.NAME).getEntries()) {
                banned.add(Map.of(
                        "name", String.valueOf(entry.getTarget()),
                        "reason", entry.getReason() != null ? entry.getReason() : "",
                        "expires", entry.getExpiration() != null ? entry.getExpiration().getTime() : 0,
                        "source", entry.getSource() != null ? entry.getSource() : ""
                ));
            }
            java.util.LinkedHashSet<String> whitelisted = new java.util.LinkedHashSet<>();
            for (OfflinePlayer p : Bukkit.getWhitelistedPlayers()) whitelisted.add(p.getName());
            java.util.LinkedHashSet<String> ops = new java.util.LinkedHashSet<>();
            for (OfflinePlayer p : Bukkit.getOperators()) ops.add(p.getName());
            return Json.toJson(Map.of("banned", banned, "whitelisted", List.copyOf(whitelisted), "ops", List.copyOf(ops)));
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.get("/api/players/online", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            List<Map<String, Object>> list = new ArrayList<>();
            for (Player p : Bukkit.getOnlinePlayers()) {
                list.add(summarize(p));
            }
            return Json.toJson(list);
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.get("/api/players/positions", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            List<Map<String, Object>> list = new ArrayList<>();
            for (Player p : Bukkit.getOnlinePlayers()) {
                org.bukkit.Location loc = p.getLocation();
                list.add(Map.of(
                        "name", p.getName(),
                        "world", loc.getWorld().getName(),
                        "x", Math.round(loc.getX() * 10.0) / 10.0,
                        "y", Math.round(loc.getY() * 10.0) / 10.0,
                        "z", Math.round(loc.getZ() * 10.0) / 10.0,
                        "yaw", loc.getYaw(),
                        "health", p.getHealth(),
                        "gamemode", p.getGameMode().name()
                ));
            }
            return Json.toJson(list);
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.get("/api/players/{name}", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            OfflinePlayer op = Bukkit.getOfflinePlayer(name);
            return Json.toJson(detail(op));
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.post("/api/players/{name}/kick", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            String reason = String.valueOf(body.getOrDefault("reason", "Kicked by admin"));
            Player target = Bukkit.getPlayerExact(name);
            if (target == null) return Map.of("ok", false, "error", "not-online");
            target.kick(Component.text(reason));
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/ban", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            String reason = String.valueOf(body.getOrDefault("reason", "Banned by admin"));
            Object minutesObj = body.get("minutes");
            Date expires = null;
            if (minutesObj instanceof Number n && n.doubleValue() > 0) {
                expires = new Date(System.currentTimeMillis() + (long) (n.doubleValue() * 60_000));
            }
            OfflinePlayer banTarget = Bukkit.getOfflinePlayer(name);
            if (expires != null) {
                banTarget.banPlayer(reason, expires, "AdminPanel");
            } else {
                banTarget.banPlayer(reason, (Date) null, "AdminPanel");
            }
            Player target = Bukkit.getPlayerExact(name);
            if (target != null) target.kick(Component.text(reason));
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/unban", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Bukkit.getBanList(BanList.Type.NAME).pardon(name);
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/whitelist", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            boolean add = Boolean.TRUE.equals(body.get("add"));
            OfflinePlayer op = Bukkit.getOfflinePlayer(name);
            op.setWhitelisted(add);
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/op", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            boolean op = Boolean.TRUE.equals(body.get("op"));
            OfflinePlayer offlinePlayer = Bukkit.getOfflinePlayer(name);
            offlinePlayer.setOp(op);
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/gamemode", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            Player target = Bukkit.getPlayerExact(name);
            if (target == null) return Map.of("ok", false, "error", "not-online");
            try {
                target.setGameMode(org.bukkit.GameMode.valueOf(String.valueOf(body.get("mode")).toUpperCase()));
                return Map.of("ok", true);
            } catch (IllegalArgumentException e) {
                return Map.of("ok", false, "error", "bad-gamemode");
            }
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/heal", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Player target = Bukkit.getPlayerExact(name);
            if (target == null) return Map.of("ok", false, "error", "not-online");
            var maxHealthAttr = target.getAttribute(org.bukkit.attribute.Attribute.MAX_HEALTH);
            target.setHealth(maxHealthAttr != null ? maxHealthAttr.getValue() : 20.0);
            target.setFoodLevel(20);
            target.setSaturation(20f);
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/mute", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            boolean muted = Boolean.TRUE.equals(body.get("muted"));
            UUID uuid = Bukkit.getOfflinePlayer(name).getUniqueId();
            plugin.getChatModeration().setMuted(uuid, muted);
            return Map.of("ok", true, "muted", muted);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/teleport", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            Player target = Bukkit.getPlayerExact(name);
            if (target == null) return Map.of("ok", false, "error", "not-online");
            Object destName = body.get("toPlayer");
            if (destName != null) {
                Player dest = Bukkit.getPlayerExact(String.valueOf(destName));
                if (dest == null) return Map.of("ok", false, "error", "destination-not-online");
                target.teleport(dest.getLocation());
                return Map.of("ok", true);
            }
            return Map.of("ok", false, "error", "no-destination");
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/players/{name}/inventory", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Player target = Bukkit.getPlayerExact(name);
            if (target == null) return Json.toJson(Map.of("ok", false, "error", "not-online"));
            return Json.toJson(Map.of("ok", true, "items", inventorySnapshot(target.getInventory())));
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.post("/api/players/{name}/inventory/give", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            Player target = Bukkit.getPlayerExact(name);
            if (target == null) return Map.of("ok", false, "error", "not-online");
            Material mat = Material.matchMaterial(String.valueOf(body.get("material")));
            if (mat == null) return Map.of("ok", false, "error", "bad-material");
            int amount = body.get("amount") instanceof Number n ? Math.max(1, n.intValue()) : 1;
            target.getInventory().addItem(new ItemStack(mat, amount));
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/inventory/clear", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Player target = Bukkit.getPlayerExact(name);
            if (target == null) return Map.of("ok", false, "error", "not-online");
            target.getInventory().clear();
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/players/{name}/balance", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            OfflinePlayer op = Bukkit.getOfflinePlayer(name);
            return Map.of("balance", plugin.getVaultHook().getBalance(op), "currency", plugin.getVaultHook().currencyNamePlural());
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/balance", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            OfflinePlayer op = Bukkit.getOfflinePlayer(name);
            double amount = body.get("amount") instanceof Number n ? n.doubleValue() : 0;
            boolean ok = plugin.getVaultHook().setBalance(op, amount);
            return Map.of("ok", ok);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/players/{name}/groups", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            UUID uuid = Bukkit.getOfflinePlayer(name).getUniqueId();
            return Map.of("groups", plugin.getLuckPermsHook().getUserGroups(uuid), "allGroups", plugin.getLuckPermsHook().listGroups());
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/players/{name}/groups", ctx -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            UUID uuid = Bukkit.getOfflinePlayer(name).getUniqueId();
            String group = String.valueOf(body.get("group"));
            boolean add = !"remove".equals(body.get("action"));
            var future = add ? plugin.getLuckPermsHook().addGroup(uuid, group) : plugin.getLuckPermsHook().removeGroup(uuid, group);
            ctx.future(() -> future.thenAccept(ok -> ctx.result(Json.toJson(Map.of("ok", ok))).contentType("application/json")));
        });
    }

    private Map<String, Object> summarize(Player p) {
        return Map.of(
                "name", p.getName(),
                "uuid", p.getUniqueId().toString(),
                "world", p.getWorld().getName(),
                "health", p.getHealth(),
                "level", p.getLevel(),
                "gameMode", p.getGameMode().name(),
                "ping", p.getPing(),
                "op", p.isOp(),
                "muted", plugin.getChatModeration().isMuted(p.getUniqueId())
        );
    }

    private Map<String, Object> detail(OfflinePlayer op) {
        Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("name", op.getName());
        m.put("uuid", op.getUniqueId().toString());
        m.put("online", op.isOnline());
        m.put("op", op.isOp());
        m.put("banned", op.isBanned());
        m.put("whitelisted", op.isWhitelisted());
        m.put("muted", plugin.getChatModeration().isMuted(op.getUniqueId()));
        m.put("firstPlayed", op.getFirstPlayed());
        m.put("lastPlayed", op.getLastPlayed());
        m.put("balance", plugin.getVaultHook().getBalance(op));
        m.put("groups", plugin.getLuckPermsHook().getUserGroups(op.getUniqueId()));
        if (op.isOnline()) {
            m.putAll(summarize((Player) op.getPlayer()));
        }
        return m;
    }

    private List<Map<String, Object>> inventorySnapshot(PlayerInventory inv) {
        List<Map<String, Object>> items = new ArrayList<>();
        ItemStack[] contents = inv.getStorageContents();
        for (int i = 0; i < contents.length; i++) {
            ItemStack it = contents[i];
            if (it == null || it.getType().isAir()) continue;
            items.add(Map.of(
                    "slot", i,
                    "material", it.getType().name(),
                    "amount", it.getAmount()
            ));
        }
        return items;
    }
}
