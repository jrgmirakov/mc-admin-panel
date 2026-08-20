package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.ws.WsHub;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.OfflinePlayer;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

/**
 * Watches for economy-balance and diamond-block-count jumps that look like a dupe/economy bug
 * rather than normal play - a legit big trade or a strip-mining haul both grow gradually, a dupe
 * exploit tends to spike within seconds. Only ever compares a player against their OWN recent
 * history (never cross-player), so it can't be thrown off by one player just being richer/luckier
 * than another. Alert-first design: freezes interactions and rolls back to the last known-good
 * snapshot rather than banning outright, since this is a heuristic and false positives (a
 * legitimate huge donation/trade) are possible.
 */
public class DupeWatch {

    private record Snapshot(long at, double balance, int diamondBlocks) {}

    private final Map<UUID, Deque<Snapshot>> history = new ConcurrentHashMap<>();
    private final Set<UUID> frozen = new CopyOnWriteArraySet<>();

    private final AdminPanelBridge plugin;

    public DupeWatch(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    private boolean enabled() {
        return plugin.getConfig().getBoolean("dupe-watch.enabled", true);
    }

    public boolean isFrozen(UUID uuid) {
        return frozen.contains(uuid);
    }

    public void unfreeze(UUID uuid) {
        frozen.remove(uuid);
    }

    public Set<UUID> frozenPlayers() {
        return frozen;
    }

    public void start() {
        Bukkit.getScheduler().runTaskTimer(plugin, this::tick,
                200L, secondsToTicks(plugin.getConfig().getInt("dupe-watch.check-interval-seconds", 30)));
    }

    private long secondsToTicks(int seconds) {
        return Math.max(20L, seconds * 20L);
    }

    private void tick() {
        if (!enabled() || !plugin.getVaultHook().isPresent()) return;

        long now = System.currentTimeMillis();
        long windowMs = plugin.getConfig().getInt("dupe-watch.window-minutes", 10) * 60_000L;

        for (Player player : Bukkit.getOnlinePlayers()) {
            UUID id = player.getUniqueId();
            double balance = plugin.getVaultHook().getBalance(player);
            int diamondBlocks = countDiamondBlocks(player);

            Deque<Snapshot> deque = history.computeIfAbsent(id, k -> new ArrayDeque<>());
            deque.addLast(new Snapshot(now, balance, diamondBlocks));
            while (!deque.isEmpty() && now - deque.peekFirst().at() > windowMs) deque.pollFirst();

            Snapshot baseline = deque.peekFirst();
            if (baseline == null || baseline == deque.peekLast()) continue;

            checkBalance(player, baseline, balance);
            checkDiamondBlocks(player, baseline, diamondBlocks);
        }
    }

    private void checkBalance(Player player, Snapshot baseline, double current) {
        double jump = current - baseline.balance();
        if (jump <= 0) return;

        double multiplier = plugin.getConfig().getDouble("dupe-watch.balance-multiplier", 20);
        double absoluteJump = plugin.getConfig().getDouble("dupe-watch.balance-absolute-jump", 100000);
        boolean multiplierTripped = baseline.balance() > 0 && current >= baseline.balance() * multiplier;
        boolean absoluteTripped = jump >= absoluteJump;
        if (!multiplierTripped && !absoluteTripped) return;

        plugin.getVaultHook().setBalance(player, baseline.balance());
        String detail = String.format(
                "Баланс: %.0f -> %.0f (+%.0f) за %d мин. Откачено до %.0f.",
                baseline.balance(), current, jump, plugin.getConfig().getInt("dupe-watch.window-minutes", 10), baseline.balance()
        );
        trigger(player, "экономика", detail);
    }

    private void checkDiamondBlocks(Player player, Snapshot baseline, int current) {
        int jump = current - baseline.diamondBlocks();
        int threshold = plugin.getConfig().getInt("dupe-watch.diamond-block-jump", 64);
        if (jump < threshold) return;

        removeDiamondBlocks(player, jump);
        String detail = String.format(
                "Алмазные блоки: %d -> %d (+%d) за %d мин. Лишнее изъято.",
                baseline.diamondBlocks(), current, jump, plugin.getConfig().getInt("dupe-watch.window-minutes", 10)
        );
        trigger(player, "инвентарь", detail);
    }

    private void trigger(Player player, String category, String detail) {
        frozen.add(player.getUniqueId());
        player.sendMessage(net.kyori.adventure.text.Component.text(
                "Твой аккаунт временно ограничен: подозрение на дюп/баг экономики. Дождись проверки администрацией.",
                net.kyori.adventure.text.format.NamedTextColor.RED
        ));

        String message = "[DupeWatch] " + player.getName() + " (" + category + ") -> " + detail + " Игрок заморожен.";
        plugin.getLogger().warning(message);

        WsHub hub = plugin.getWsHub();
        if (hub != null) {
            hub.broadcastAlert("dupe", Map.of("player", player.getName(), "category", category, "detail", detail));
        }
        plugin.getTelegramNotifier().send("⚠ Обнаружен возможный дюп/баг\nИгрок: " + player.getName()
                + "\nТип: " + category + "\n" + detail);
    }

    private int countDiamondBlocks(Player player) {
        int total = 0;
        for (ItemStack stack : player.getInventory().getContents()) {
            if (stack != null && stack.getType() == Material.DIAMOND_BLOCK) total += stack.getAmount();
        }
        return total;
    }

    private void removeDiamondBlocks(Player player, int amount) {
        ItemStack toRemove = new ItemStack(Material.DIAMOND_BLOCK, amount);
        player.getInventory().removeItem(toRemove);
    }

    public void clear(Player player) {
        history.remove(player.getUniqueId());
    }
}
