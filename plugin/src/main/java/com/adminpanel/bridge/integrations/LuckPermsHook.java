package com.adminpanel.bridge.integrations;

import net.luckperms.api.LuckPerms;
import net.luckperms.api.LuckPermsProvider;
import net.luckperms.api.model.group.Group;
import net.luckperms.api.model.user.User;
import net.luckperms.api.node.Node;
import net.luckperms.api.node.types.InheritanceNode;
import org.bukkit.Bukkit;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

public class LuckPermsHook {

    private LuckPerms api;

    public boolean tryHook() {
        if (Bukkit.getPluginManager().getPlugin("LuckPerms") == null) return false;
        try {
            this.api = LuckPermsProvider.get();
            return true;
        } catch (IllegalStateException e) {
            return false;
        }
    }

    public boolean isPresent() {
        return api != null;
    }

    public List<Map<String, Object>> listGroups() {
        if (!isPresent()) return List.of();
        return api.getGroupManager().getLoadedGroups().stream()
                .map(g -> Map.<String, Object>of(
                        "name", g.getName(),
                        "displayName", g.getDisplayName() != null ? g.getDisplayName() : g.getName(),
                        "weight", g.getWeight().orElse(0)
                ))
                .collect(Collectors.toList());
    }

    public List<String> getUserGroups(UUID uuid) {
        if (!isPresent()) return List.of();
        User user = api.getUserManager().getUser(uuid);
        if (user == null) return List.of();
        List<String> groups = new ArrayList<>();
        for (Node node : user.getNodes()) {
            if (node instanceof InheritanceNode in) {
                groups.add(in.getGroupName());
            }
        }
        return groups;
    }

    public CompletableFuture<Boolean> addGroup(UUID uuid, String groupName) {
        if (!isPresent()) return CompletableFuture.completedFuture(false);
        Group group = api.getGroupManager().getGroup(groupName);
        if (group == null) return CompletableFuture.completedFuture(false);
        return api.getUserManager().modifyUser(uuid, user -> user.data().add(InheritanceNode.builder(group).build()))
                .thenApply(v -> true);
    }

    public CompletableFuture<Boolean> removeGroup(UUID uuid, String groupName) {
        if (!isPresent()) return CompletableFuture.completedFuture(false);
        Group group = api.getGroupManager().getGroup(groupName);
        if (group == null) return CompletableFuture.completedFuture(false);
        return api.getUserManager().modifyUser(uuid, user -> user.data().remove(InheritanceNode.builder(group).build()))
                .thenApply(v -> true);
    }
}
