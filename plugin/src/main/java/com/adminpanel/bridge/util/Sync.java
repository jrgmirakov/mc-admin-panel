package com.adminpanel.bridge.util;

import org.bukkit.Bukkit;
import org.bukkit.plugin.Plugin;

import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;

/** Bridges async Javalin/Jetty request threads to the main server thread, which almost all Bukkit API requires. */
public final class Sync {

    private Sync() {
    }

    public static <T> CompletableFuture<T> run(Plugin plugin, Callable<T> task) {
        CompletableFuture<T> cf = new CompletableFuture<>();
        Bukkit.getScheduler().runTask(plugin, () -> {
            try {
                cf.complete(task.call());
            } catch (Throwable e) {
                cf.completeExceptionally(e);
            }
        });
        return cf;
    }
}
