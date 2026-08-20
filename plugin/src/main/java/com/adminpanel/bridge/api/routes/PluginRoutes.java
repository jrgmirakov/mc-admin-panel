package com.adminpanel.bridge.api.routes;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.util.Json;
import com.adminpanel.bridge.util.Sync;
import io.javalin.Javalin;
import org.bukkit.Bukkit;
import org.bukkit.plugin.InvalidDescriptionException;
import org.bukkit.plugin.InvalidPluginException;
import org.bukkit.plugin.Plugin;
import org.bukkit.plugin.PluginManager;
import org.bukkit.plugin.UnknownDependencyException;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

public class PluginRoutes {

    private final AdminPanelBridge plugin;

    public PluginRoutes(AdminPanelBridge plugin) {
        this.plugin = plugin;
    }

    public void register(Javalin app) {

        app.get("/api/plugins", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            List<Map<String, Object>> list = new ArrayList<>();
            for (Plugin p : Bukkit.getPluginManager().getPlugins()) {
                list.add(Map.of(
                        "name", p.getName(),
                        "version", p.getDescription().getVersion(),
                        "enabled", p.isEnabled(),
                        "authors", p.getDescription().getAuthors(),
                        "isBridge", p.getName().equals(this.plugin.getDescription().getName())
                ));
            }
            return Json.toJson(list);
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.post("/api/plugins/{name}/toggle", ctx -> ctx.future(() -> Sync.run(plugin, () -> {
            String name = ctx.pathParam("name");
            Map<String, Object> body = Json.parseObject(ctx.body());
            boolean enable = Boolean.TRUE.equals(body.get("enabled"));
            Plugin target = Bukkit.getPluginManager().getPlugin(name);
            if (target == null) return Map.of("ok", false, "error", "not-found");
            if (target.getName().equals(plugin.getDescription().getName())) {
                return Map.of("ok", false, "error", "cannot-disable-self");
            }
            PluginManager pm = Bukkit.getPluginManager();
            if (enable) {
                pm.enablePlugin(target);
            } else {
                pm.disablePlugin(target);
            }
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        // Jars sitting in the plugins/ folder that the JVM hasn't loaded yet - the common case is
        // a jar just downloaded from the marketplace, which normally needs a full server restart
        // before it does anything. Bukkit's PluginManager can load+enable a jar from disk without
        // restarting (same trick PlugMan uses), so surface that instead of forcing a restart.
        app.get("/api/plugins/on-disk", ctx -> ctx.future(() -> Sync.run(this.plugin, () -> {
            File pluginsDir = this.plugin.getDataFolder().getParentFile();
            Set<String> loadedJarNames = loadedJarFileNames();

            List<String> jars = new ArrayList<>();
            File[] files = pluginsDir.listFiles((dir, name) -> name.toLowerCase().endsWith(".jar"));
            if (files != null) {
                for (File f : files) {
                    if (!loadedJarNames.contains(f.getName())) jars.add(f.getName());
                }
            }
            return Json.toJson(Map.of("unloaded", jars));
        }).thenAccept(json -> ctx.result(json).contentType("application/json"))));

        app.post("/api/plugins/load", ctx -> ctx.future(() -> Sync.run(this.plugin, () -> {
            Map<String, Object> body = Json.parseObject(ctx.body());
            String filename = String.valueOf(body.get("filename"));
            File pluginsDir = this.plugin.getDataFolder().getParentFile();
            File jarFile = new File(pluginsDir, filename);

            if (!jarFile.getParentFile().equals(pluginsDir) || !jarFile.exists()) {
                return Map.of("ok", false, "error", "file-not-found");
            }
            try {
                Plugin loaded = Bukkit.getPluginManager().loadPlugin(jarFile);
                if (loaded == null) return Map.of("ok", false, "error", "load-returned-null");
                Bukkit.getPluginManager().enablePlugin(loaded);
                return Map.of("ok", true, "name", loaded.getName());
            } catch (InvalidPluginException | InvalidDescriptionException | UnknownDependencyException e) {
                return Map.of("ok", false, "error", e.getClass().getSimpleName(), "detail", String.valueOf(e.getMessage()));
            }
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        // Every plugin keeps its own settings in plugins/<Name>/ - this browses that folder for
        // human-editable config files (skips binaries/databases by extension and size) so an admin
        // can tweak a third-party plugin's config without SFTP/RDP into the machine.
        app.get("/api/plugins/{name}/config-files", ctx -> ctx.future(() -> Sync.run(this.plugin, () -> {
            Plugin target = Bukkit.getPluginManager().getPlugin(ctx.pathParam("name"));
            if (target == null) return Map.of("error", "not-found");
            File dir = target.getDataFolder();
            List<String> files = new ArrayList<>();
            if (dir.isDirectory()) collectConfigFiles(dir, dir, files, 0);
            return Map.of("files", files);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.get("/api/plugins/{name}/config-file", ctx -> ctx.future(() -> Sync.run(this.plugin, () -> {
            Plugin target = Bukkit.getPluginManager().getPlugin(ctx.pathParam("name"));
            if (target == null) return Map.of("ok", false, "error", "not-found");
            File file = safeResolve(target.getDataFolder(), ctx.queryParam("path"));
            if (file == null || !file.isFile()) return Map.of("ok", false, "error", "file-not-found");
            try {
                if (file.length() > 512_000) return Map.of("ok", false, "error", "file-too-large");
                return Map.of("ok", true, "content", Files.readString(file.toPath(), StandardCharsets.UTF_8));
            } catch (IOException e) {
                return Map.of("ok", false, "error", "read-failed", "detail", String.valueOf(e.getMessage()));
            }
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        app.post("/api/plugins/{name}/config-file", ctx -> ctx.future(() -> Sync.run(this.plugin, () -> {
            Plugin target = Bukkit.getPluginManager().getPlugin(ctx.pathParam("name"));
            if (target == null) return Map.of("ok", false, "error", "not-found");
            Map<String, Object> body = Json.parseObject(ctx.body());
            File file = safeResolve(target.getDataFolder(), String.valueOf(body.get("path")));
            String content = String.valueOf(body.getOrDefault("content", ""));
            if (file == null) return Map.of("ok", false, "error", "bad-path");
            if (content.length() > 512_000) return Map.of("ok", false, "error", "content-too-large");
            try {
                Files.createDirectories(file.getParentFile().toPath());
                Files.writeString(file.toPath(), content, StandardCharsets.UTF_8);
                return Map.of("ok", true);
            } catch (IOException e) {
                return Map.of("ok", false, "error", "write-failed", "detail", String.valueOf(e.getMessage()));
            }
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));

        // "Reload" here means disable+enable, which is what most plugins treat as their cue to
        // re-read config.yml from disk - not every plugin handles that cleanly (some expect a full
        // JVM restart), so this is a best-effort convenience, not a guarantee.
        app.post("/api/plugins/{name}/reload", ctx -> ctx.future(() -> Sync.run(this.plugin, () -> {
            Plugin target = Bukkit.getPluginManager().getPlugin(ctx.pathParam("name"));
            if (target == null) return Map.of("ok", false, "error", "not-found");
            if (target.getName().equals(this.plugin.getDescription().getName())) {
                return Map.of("ok", false, "error", "cannot-reload-self");
            }
            PluginManager pm = Bukkit.getPluginManager();
            pm.disablePlugin(target);
            pm.enablePlugin(target);
            return Map.of("ok", true);
        }).thenAccept(res -> ctx.result(Json.toJson(res)).contentType("application/json"))));
    }

    private static final Set<String> CONFIG_EXTENSIONS = Set.of(
            "yml", "yaml", "json", "properties", "conf", "cfg", "toml", "txt"
    );

    private static final Set<String> DATA_DIR_NAMES = Set.of(
            "userdata", "playerdata", "playerstats", "player_data", "logs", "log", "data", "backups", "cache", "database"
    );

    private void collectConfigFiles(File root, File dir, List<String> out, int depth) {
        if (depth > 2) return;
        File[] entries = dir.listFiles();
        if (entries == null) return;
        for (File entry : entries) {
            if (entry.isDirectory()) {
                // Per-player data dumps (Essentials userdata/, playerdata/, etc) aren't "config" -
                // they're personal data (balances, inventories, positions) for potentially every
                // player who's ever joined, and have no business being editable from a "plugin
                // config" screen.
                if (DATA_DIR_NAMES.contains(entry.getName().toLowerCase())) continue;
                collectConfigFiles(root, entry, out, depth + 1);
            } else {
                int dot = entry.getName().lastIndexOf('.');
                String ext = dot >= 0 ? entry.getName().substring(dot + 1).toLowerCase() : "";
                if (CONFIG_EXTENSIONS.contains(ext) && entry.length() <= 512_000) {
                    out.add(root.toPath().relativize(entry.toPath()).toString().replace('\\', '/'));
                }
            }
        }
    }

    /** Resolves a relative path against the plugin's own data folder, refusing anything that escapes it. */
    private File safeResolve(File baseDir, String relativePath) {
        if (relativePath == null || relativePath.isBlank()) return null;
        try {
            File base = baseDir.getCanonicalFile();
            File target = new File(base, relativePath).getCanonicalFile();
            if (!target.getPath().startsWith(base.getPath() + File.separator) && !target.equals(base)) {
                return null;
            }
            return target;
        } catch (IOException e) {
            return null;
        }
    }

    private Set<String> loadedJarFileNames() {
        Set<String> names = new HashSet<>();
        for (Plugin p : Bukkit.getPluginManager().getPlugins()) {
            try {
                File source = new File(p.getClass().getProtectionDomain().getCodeSource().getLocation().toURI());
                names.add(source.getName());
            } catch (Exception ignored) {
                // Can't resolve this one's source jar (unusual classloader) - worst case it shows
                // up as "unloaded" even though it's really loaded, which just means the load
                // button no-ops with an already-loaded-ish error rather than anything harmful.
            }
        }
        return names;
    }
}
