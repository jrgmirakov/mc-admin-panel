package com.adminpanel.bridge.features;

import com.adminpanel.bridge.AdminPanelBridge;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Off by default. When enabled, every chat message is (asynchronously, never blocking the chat
 * thread) sent to Groq's chat-completions API with a classification prompt; a flagged message
 * gets muted/kicked per configured action. False positives are inherent to any LLM classifier -
 * this is a best-effort filter, not a guarantee, which is exactly why it defaults to off and the
 * mildest action (mute) rather than ever auto-banning on a single AI call.
 */
public class AiModeration {

    private final AdminPanelBridge plugin;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final Pattern classificationPattern = Pattern.compile("(VIOLATION|OK)", Pattern.CASE_INSENSITIVE);
    private final java.util.Map<UUID, Integer> strikes = new ConcurrentHashMap<>();

    public AiModeration(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    private boolean enabled() {
        return plugin.getConfig().getBoolean("ai-moderation.enabled", false);
    }

    private String apiKey() {
        return plugin.getConfig().getString("ai-moderation.groq-api-key", "");
    }

    public void checkAsync(Player player, String message) {
        if (!enabled() || apiKey().isBlank()) return;

        CompletableFuture.runAsync(() -> {
            try {
                String result = classify(message);
                if (result != null && result.equalsIgnoreCase("VIOLATION")) {
                    Bukkit.getScheduler().runTask(plugin, () -> onViolation(player));
                }
            } catch (Exception e) {
                plugin.getLogger().warning("[AiModeration] Groq request failed: " + e.getMessage());
            }
        });
    }

    private String classify(String message) throws Exception {
        String systemPrompt = "You moderate a Minecraft server chat. Reply with exactly one word: "
                + "VIOLATION if the message contains toxicity, harassment, hate speech, slurs, or serious rule-breaking, "
                + "OK otherwise. Be lenient with normal gameplay banter/trash talk - only flag genuinely toxic content.";
        String escaped = message.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ");
        String body = "{\"model\":\"llama-3.1-8b-instant\",\"max_tokens\":5,\"temperature\":0,\"messages\":["
                + "{\"role\":\"system\",\"content\":\"" + systemPrompt + "\"},"
                + "{\"role\":\"user\",\"content\":\"" + escaped + "\"}]}";

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create("https://api.groq.com/openai/v1/chat/completions"))
                .header("Authorization", "Bearer " + apiKey())
                .header("Content-Type", "application/json")
                .timeout(Duration.ofSeconds(10))
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();

        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) {
            plugin.getLogger().warning("[AiModeration] Groq returned " + res.statusCode() + ": " + res.body());
            return null;
        }
        Matcher m = classificationPattern.matcher(res.body());
        return m.find() ? m.group(1) : null;
    }

    private void onViolation(Player player) {
        String action = plugin.getConfig().getString("ai-moderation.action", "mute");
        int strikeCount = strikes.merge(player.getUniqueId(), 1, Integer::sum);
        plugin.getLogger().warning("[AiModeration] " + player.getName() + " flagged (strike " + strikeCount + "), action=" + action);

        switch (action) {
            case "kick" -> player.kick(Component.text("Кикнут ИИ-модерацией чата за нарушение правил."));
            case "ban" -> {
                Bukkit.getBanList(org.bukkit.BanList.Type.NAME).addBan(player.getName(), "ИИ-модерация: нарушение правил чата", null, "AiModeration");
                player.kick(Component.text("Забанен ИИ-модерацией чата за нарушение правил."));
            }
            default -> {
                plugin.getChatModeration().setMuted(player.getUniqueId(), true);
                player.sendMessage(Component.text("Вы получили мут от ИИ-модерации за нарушение правил чата."));
            }
        }
    }
}
