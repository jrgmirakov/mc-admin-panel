package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Basic connection-spam guard: too many join attempts from the same IP in a short window gets
 * temporarily rejected. This is NOT protection against a real volumetric DDoS (that has to be
 * handled upstream, at the network/tunnel level) - it only stops the simple "bot spams
 * reconnects" case.
 */
public class DdosProtection {

    private final AdminPanelBridge plugin;
    private final Map<String, long[]> joinTimestamps = new ConcurrentHashMap<>(); // ip -> [count, windowStart]

    public DdosProtection(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public boolean enabled() {
        return plugin.getConfig().getBoolean("ddos-protection.enabled", false);
    }

    public void applyConfig(boolean enabled, int maxJoinsPerIpPerMinute) {
        plugin.getConfig().set("ddos-protection.enabled", enabled);
        plugin.getConfig().set("ddos-protection.max-joins-per-ip-per-minute", maxJoinsPerIpPerMinute);
        plugin.saveConfig();
    }

    /** @return true if this connection attempt should be rejected. */
    public boolean shouldReject(String ip) {
        if (!enabled()) return false;
        int max = plugin.getConfig().getInt("ddos-protection.max-joins-per-ip-per-minute", 6);
        long now = System.currentTimeMillis();

        long[] entry = joinTimestamps.computeIfAbsent(ip, k -> new long[] { 0, now });
        synchronized (entry) {
            if (now - entry[1] > 60_000) {
                entry[0] = 0;
                entry[1] = now;
            }
            entry[0]++;
            return entry[0] > max;
        }
    }
}
