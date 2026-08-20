package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/** Fire-and-forget alerts to a Telegram bot/chat, configured from the panel like the Groq key. */
public class TelegramNotifier {

    private final AdminPanelBridge plugin;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    public TelegramNotifier(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public boolean isConfigured() {
        return !botToken().isBlank() && !chatId().isBlank();
    }

    private String botToken() {
        return plugin.getConfig().getString("telegram.bot-token", "");
    }

    private String chatId() {
        return plugin.getConfig().getString("telegram.chat-id", "");
    }

    public void send(String text) {
        if (!isConfigured()) return;
        CompletableFuture.runAsync(() -> {
            try {
                String encoded = java.net.URLEncoder.encode(text, StandardCharsets.UTF_8);
                String body = "chat_id=" + java.net.URLEncoder.encode(chatId(), StandardCharsets.UTF_8)
                        + "&text=" + encoded;
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create("https://api.telegram.org/bot" + botToken() + "/sendMessage"))
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .timeout(Duration.ofSeconds(10))
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build();
                HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
                if (res.statusCode() != 200) {
                    plugin.getLogger().warning("[Telegram] send failed (" + res.statusCode() + "): " + res.body());
                }
            } catch (Exception e) {
                plugin.getLogger().warning("[Telegram] send failed: " + e.getMessage());
            }
        });
    }
}
