package com.adminpanel.bridge.features;

import java.util.Collections;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** In-memory mute list (server-restart clears it, matching how a normal "temp mute" is expected to behave). */
public class ChatModeration {

    private final Set<UUID> muted = Collections.newSetFromMap(new ConcurrentHashMap<>());

    public boolean isMuted(UUID uuid) {
        return muted.contains(uuid);
    }

    public void setMuted(UUID uuid, boolean value) {
        if (value) muted.add(uuid);
        else muted.remove(uuid);
    }
}
