package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.entity.Player;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.persistence.PersistentDataType;

import java.util.List;

/**
 * Runtime behaviour for the maintenance-mode entertainment hub: NPC click routing, the PVP kit
 * menu, and the atmospheric-tour menu. NPCs carry their action as a PersistentDataContainer tag
 * (set once at build time in HubBuilder) rather than an in-memory registry, so clicks still work
 * correctly after a server restart without needing to re-index anything.
 */
public class HubManager {

    public static final NamespacedKey ACTION_KEY = new NamespacedKey("adminpanelbridge", "hub_action");
    public static final NamespacedKey MENU_ITEM_KEY = new NamespacedKey("adminpanelbridge", "hub_menu_action");

    public static final String PVP_MENU_TITLE = "Тех.обслуживание — Арена";
    public static final String TOUR_MENU_TITLE = "Тех.обслуживание — Путешествие";

    private static final List<Material> WARRIOR_KIT = List.of(
            Material.IRON_SWORD, Material.IRON_HELMET, Material.IRON_CHESTPLATE,
            Material.IRON_LEGGINGS, Material.IRON_BOOTS, Material.SHIELD);
    private static final List<Material> ARCHER_KIT = List.of(
            Material.BOW, Material.ARROW, Material.LEATHER_HELMET, Material.LEATHER_CHESTPLATE,
            Material.LEATHER_LEGGINGS, Material.LEATHER_BOOTS, Material.IRON_SWORD);

    private final AdminPanelBridge plugin;

    public HubManager(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void handleNpcClick(Player player, String action) {
        switch (action) {
            case "PVP_MENU" -> player.openInventory(buildPvpMenu());
            case "TOUR_MENU" -> player.openInventory(buildTourMenu());
            case "PARKOUR_START" -> {
                player.sendMessage(Component.text(
                        "Паркур: прыгай по блокам наверх. Упадёшь — вернём сюда же. В конце награда.",
                        NamedTextColor.YELLOW));
                player.teleport(HubBuilder.parkourStart(plugin));
            }
            case "FISHING_START" -> {
                player.getInventory().addItem(new ItemStack(Material.FISHING_ROD));
                player.teleport(HubBuilder.fishingSpot(plugin));
                player.sendMessage(Component.text("Удочка в кармане — удачи с уловом!", NamedTextColor.AQUA));
            }
            case "LEAVE_ARENA" -> {
                for (Material m : WARRIOR_KIT) player.getInventory().removeItem(new ItemStack(m, 64));
                for (Material m : ARCHER_KIT) player.getInventory().removeItem(new ItemStack(m, 64));
                goHome(player);
            }
            case "GO_HOME" -> goHome(player);
            default -> {}
        }
    }

    private void goHome(Player player) {
        Location home = plugin.getMaintenanceMode().roomSpawn();
        if (home != null) player.teleport(home);
        player.sendMessage(Component.text("Вернул тебя в холл.", NamedTextColor.GRAY));
    }

    public void handleMenuClick(Player player, String action) {
        switch (action) {
            case "KIT_WARRIOR" -> giveKitAndEnterArena(player, true);
            case "KIT_ARCHER" -> giveKitAndEnterArena(player, false);
            case "TOUR_BEACH" -> teleportToTour(player, HubBuilder.tourBeach(plugin), "Пляж");
            case "TOUR_FOREST" -> teleportToTour(player, HubBuilder.tourForest(plugin), "Ночной лес");
            case "TOUR_MOUNTAIN" -> teleportToTour(player, HubBuilder.tourMountain(plugin), "Горная смотровая");
            case "TOUR_LIBRARY" -> teleportToTour(player, HubBuilder.tourLibrary(plugin), "Библиотека");
            default -> {}
        }
    }

    private void teleportToTour(Player player, Location loc, String name) {
        player.closeInventory();
        player.teleport(loc);
        player.sendMessage(Component.text("Добро пожаловать: " + name + ". Табличка рядом вернёт тебя в холл.",
                NamedTextColor.AQUA));
    }

    private void giveKitAndEnterArena(Player player, boolean warrior) {
        player.closeInventory();
        // Adds items on top of whatever the player already has - never clears/overwrites their
        // real inventory, so nothing of theirs can be lost by walking in here. Taken back again
        // by the "Выход" NPC at the arena via LEAVE_ARENA.
        for (Material m : (warrior ? WARRIOR_KIT : ARCHER_KIT)) {
            player.getInventory().addItem(new ItemStack(m, m == Material.ARROW ? 32 : 1));
        }
        player.setHealth(20);
        player.setFoodLevel(20);
        Location arena = HubBuilder.arenaSpawn(plugin);
        player.teleport(arena);

        long othersHere = arena.getWorld().getPlayers().stream()
                .filter(p -> !p.getUniqueId().equals(player.getUniqueId()))
                .filter(p -> p.getLocation().distanceSquared(arena) < 30 * 30)
                .count();
        if (othersHere == 0) {
            player.sendMessage(Component.text(
                    "Кит выдан. Пока на арене больше никого — позови друзей или подожди соперника.",
                    NamedTextColor.GOLD));
        } else {
            player.sendMessage(Component.text(
                    "Кит выдан — на арене есть с кем биться! Табличка у входа вернёт тебя в холл.",
                    NamedTextColor.GREEN));
        }
    }

    private Inventory buildPvpMenu() {
        Inventory inv = Bukkit.createInventory(null, 9, Component.text(PVP_MENU_TITLE));
        inv.setItem(2, menuItem(Material.IRON_SWORD, "Воин", NamedTextColor.RED,
                List.of("Меч, броня, щит", "Открывает арену"), "KIT_WARRIOR"));
        inv.setItem(6, menuItem(Material.BOW, "Лучник", NamedTextColor.GREEN,
                List.of("Лук, стрелы, лёгкая броня", "Открывает арену"), "KIT_ARCHER"));
        return inv;
    }

    private Inventory buildTourMenu() {
        Inventory inv = Bukkit.createInventory(null, 9, Component.text(TOUR_MENU_TITLE));
        inv.setItem(1, menuItem(Material.SAND, "Пляж", NamedTextColor.YELLOW,
                List.of("Тёплый песок, тихий прибой"), "TOUR_BEACH"));
        inv.setItem(3, menuItem(Material.DARK_OAK_SAPLING, "Ночной лес", NamedTextColor.DARK_GREEN,
                List.of("Тихо, атмосферно, фонари"), "TOUR_FOREST"));
        inv.setItem(5, menuItem(Material.SNOW_BLOCK, "Горная смотровая", NamedTextColor.AQUA,
                List.of("Вид со скалы под звёздами"), "TOUR_MOUNTAIN"));
        inv.setItem(7, menuItem(Material.BOOK, "Библиотека", NamedTextColor.GOLD,
                List.of("Уголок для чтения"), "TOUR_LIBRARY"));
        return inv;
    }

    private ItemStack menuItem(Material material, String name, NamedTextColor color, List<String> lore, String action) {
        ItemStack item = new ItemStack(material);
        ItemMeta meta = item.getItemMeta();
        meta.displayName(Component.text(name, color).decoration(TextDecoration.ITALIC, false));
        meta.lore(lore.stream()
                .map(l -> (Component) Component.text(l, NamedTextColor.GRAY).decoration(TextDecoration.ITALIC, false))
                .toList());
        meta.getPersistentDataContainer().set(MENU_ITEM_KEY, PersistentDataType.STRING, action);
        item.setItemMeta(meta);
        return item;
    }
}
