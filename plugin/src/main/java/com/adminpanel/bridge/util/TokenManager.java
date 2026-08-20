package com.adminpanel.bridge.util;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Holds the long-lived API bearer token (server<->plugin auth) and short-lived
 * one-time launch tokens minted by /panel (in-game link -> web session).
 */
public class TokenManager {

    private static final long LAUNCH_TOKEN_TTL_MS = 2 * 60 * 1000L;

    private final String apiToken;
    private final Map<String, LaunchToken> launchTokens = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();

    public TokenManager(String apiToken) {
        this.apiToken = apiToken;
    }

    public boolean isValidApiToken(String candidate) {
        return apiToken != null && !apiToken.isBlank() && apiToken.equals(candidate);
    }

    public String mintLaunchToken(UUID playerUuid, String playerName) {
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes(24));
        launchTokens.put(token, new LaunchToken(playerUuid, playerName, System.currentTimeMillis() + LAUNCH_TOKEN_TTL_MS));
        return token;
    }

    /** Single-use: returns the token payload and removes it, or null if missing/expired. */
    public LaunchToken consumeLaunchToken(String token) {
        LaunchToken t = launchTokens.remove(token);
        if (t == null) return null;
        if (t.expiresAt < System.currentTimeMillis()) return null;
        return t;
    }

    private byte[] randomBytes(int n) {
        byte[] b = new byte[n];
        random.nextBytes(b);
        return b;
    }

    public record LaunchToken(UUID playerUuid, String playerName, long expiresAt) {
    }
}
