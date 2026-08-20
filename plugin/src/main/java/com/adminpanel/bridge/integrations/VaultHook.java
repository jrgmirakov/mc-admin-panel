package com.adminpanel.bridge.integrations;

import net.milkbowl.vault.economy.Economy;
import org.bukkit.OfflinePlayer;
import org.bukkit.plugin.RegisteredServiceProvider;
import org.bukkit.plugin.java.JavaPlugin;

public class VaultHook {

    private Economy economy;

    public boolean tryHook(JavaPlugin plugin) {
        if (plugin.getServer().getPluginManager().getPlugin("Vault") == null) return false;
        RegisteredServiceProvider<Economy> rsp = plugin.getServer().getServicesManager().getRegistration(Economy.class);
        if (rsp == null) return false;
        this.economy = rsp.getProvider();
        return true;
    }

    public boolean isPresent() {
        return economy != null;
    }

    public double getBalance(OfflinePlayer player) {
        if (!isPresent()) return 0;
        return economy.getBalance(player);
    }

    public boolean setBalance(OfflinePlayer player, double amount) {
        if (!isPresent()) return false;
        double current = economy.getBalance(player);
        double diff = amount - current;
        if (diff > 0) {
            economy.depositPlayer(player, diff);
        } else if (diff < 0) {
            economy.withdrawPlayer(player, -diff);
        }
        return true;
    }

    public boolean deposit(OfflinePlayer player, double amount) {
        if (!isPresent()) return false;
        return economy.depositPlayer(player, amount).transactionSuccess();
    }

    public boolean withdraw(OfflinePlayer player, double amount) {
        if (!isPresent()) return false;
        return economy.withdrawPlayer(player, amount).transactionSuccess();
    }

    public String currencyNamePlural() {
        return isPresent() ? economy.currencyNamePlural() : "";
    }
}
