package com.adminpanel.bridge.listeners;

import com.adminpanel.bridge.features.AiModeration;
import com.adminpanel.bridge.features.ChatModeration;
import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;

public class ChatListener implements Listener {

    private final ChatModeration moderation;
    private final AiModeration aiModeration;

    public ChatListener(ChatModeration moderation, AiModeration aiModeration) {
        this.moderation = moderation;
        this.aiModeration = aiModeration;
    }

    @EventHandler
    public void onChat(AsyncChatEvent event) {
        if (moderation.isMuted(event.getPlayer().getUniqueId())) {
            event.setCancelled(true);
            event.getPlayer().sendMessage(Component.text("Вы в муте и не можете писать в чат."));
            return;
        }
        String plain = PlainTextComponentSerializer.plainText().serialize(event.message());
        aiModeration.checkAsync(event.getPlayer(), plain);
    }
}
