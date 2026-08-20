package com.adminpanel.bridge;

import com.adminpanel.bridge.api.ApiServer;
import com.adminpanel.bridge.console.ConsoleCapture;
import com.adminpanel.bridge.features.AiModeration;
import com.adminpanel.bridge.features.AntiCheat;
import com.adminpanel.bridge.features.ChatModeration;
import com.adminpanel.bridge.features.DdosProtection;
import com.adminpanel.bridge.features.HealthDisplay;
import com.adminpanel.bridge.features.DupeWatch;
import com.adminpanel.bridge.features.HeatmapTracker;
import com.adminpanel.bridge.features.CheckMode;
import com.adminpanel.bridge.features.HubBuilder;
import com.adminpanel.bridge.features.HubManager;
import com.adminpanel.bridge.features.MaintenanceMode;
import com.adminpanel.bridge.features.RankAnimator;
import com.adminpanel.bridge.features.TelegramNotifier;
import com.adminpanel.bridge.features.XRayWatch;
import com.adminpanel.bridge.features.ZombieRange;
import com.adminpanel.bridge.features.AquaticLife;
import com.adminpanel.bridge.integrations.LuckPermsHook;
import com.adminpanel.bridge.integrations.VaultHook;
import com.adminpanel.bridge.util.TokenManager;
import com.adminpanel.bridge.ws.WsHub;
import org.bukkit.Bukkit;
import org.bukkit.plugin.java.JavaPlugin;

import java.security.SecureRandom;
import java.util.Base64;

public class AdminPanelBridge extends JavaPlugin {

    private static AdminPanelBridge instance;

    private ApiServer apiServer;
    private ConsoleCapture consoleCapture;
    private WsHub wsHub;
    private TokenManager tokenManager;
    private LuckPermsHook luckPermsHook;
    private VaultHook vaultHook;
    private HealthDisplay healthDisplay;
    private ChatModeration chatModeration;
    private AntiCheat antiCheat;
    private AiModeration aiModeration;
    private DdosProtection ddosProtection;
    private XRayWatch xRayWatch;
    private MaintenanceMode maintenanceMode;
    private TelegramNotifier telegramNotifier;
    private DupeWatch dupeWatch;
    private HeatmapTracker heatmapTracker;
    private HubManager hubManager;
    private CheckMode checkMode;
    private RankAnimator rankAnimator;
    private ZombieRange zombieRange;
    private AquaticLife aquaticLife;

    public static AdminPanelBridge get() {
        return instance;
    }

    @Override
    public void onEnable() {
        instance = this;
        saveDefaultConfig();
        ensureApiToken();

        this.tokenManager = new TokenManager(getConfig().getString("api.token"));
        this.wsHub = new WsHub();
        this.luckPermsHook = new LuckPermsHook();
        this.vaultHook = new VaultHook();

        luckPermsHook.tryHook();
        vaultHook.tryHook(this);

        this.healthDisplay = new HealthDisplay(this);
        healthDisplay.apply();
        this.chatModeration = new ChatModeration();
        this.antiCheat = new AntiCheat(this);
        antiCheat.start();
        this.aiModeration = new AiModeration(this);
        this.ddosProtection = new DdosProtection(this);
        this.xRayWatch = new XRayWatch(this);
        this.maintenanceMode = new MaintenanceMode(this);
        this.telegramNotifier = new TelegramNotifier(this);
        this.dupeWatch = new DupeWatch(this);
        dupeWatch.start();
        this.heatmapTracker = new HeatmapTracker(this);
        heatmapTracker.start();
        this.hubManager = new HubManager(this);
        try {
            maintenanceMode.ensureRoomBuilt();
            HubBuilder.build(this);
        } catch (Exception e) {
            getLogger().log(java.util.logging.Level.SEVERE, "[HubBuilder] failed to build maintenance hub", e);
        }
        this.checkMode = new CheckMode(this);
        try {
            checkMode.ensureWorldExists();
        } catch (Exception e) {
            getLogger().log(java.util.logging.Level.SEVERE, "[CheckMode] failed to create check world", e);
        }
        this.rankAnimator = new RankAnimator(this);
        rankAnimator.start();
        this.zombieRange = new ZombieRange(this);
        zombieRange.start();
        this.aquaticLife = new AquaticLife(this);
        aquaticLife.start();

        this.consoleCapture = new ConsoleCapture(wsHub);
        consoleCapture.attach();

        this.apiServer = new ApiServer(this);
        apiServer.start();

        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.PlayerEventListener(wsHub), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.ChatListener(chatModeration, aiModeration), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.AntiCheatListener(antiCheat), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.DdosListener(ddosProtection), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.XRayListener(xRayWatch), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.MaintenanceListener(maintenanceMode), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.DupeWatchListener(dupeWatch), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.HeatmapListener(heatmapTracker), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.HubListener(hubManager), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.HubSafetyListener(), this);
        getServer().getPluginManager().registerEvents(new com.adminpanel.bridge.listeners.ZombieRangeListener(zombieRange), this);
        getServer().getPluginManager().registerEvents(aquaticLife, this);
        getServer().getPluginCommand("panel").setExecutor(new com.adminpanel.bridge.command.PanelCommand());
        getServer().getPluginCommand("техобслуживание").setExecutor(new com.adminpanel.bridge.command.MaintenanceCommand());
        getServer().getPluginCommand("check").setExecutor(new com.adminpanel.bridge.command.CheckCommand());
        getServer().getPluginCommand("тир").setExecutor(new com.adminpanel.bridge.command.ZombieRangeCommand());
        getServer().getPluginCommand("тердебаг").setExecutor(new com.adminpanel.bridge.command.TerrainDebugCommand());

        Bukkit.getScheduler().runTaskTimer(this, () -> wsHub.broadcastStats(), 20L, 20L);

        // Paper's /tick rate resets to the vanilla 20 on every boot - it's a runtime-only
        // setting, not persisted to any config file - so it has to be re-applied here on
        // every startup to keep the server running at the owner's requested 25 TPS target.
        Bukkit.getScheduler().runTask(this, () -> Bukkit.dispatchCommand(Bukkit.getConsoleSender(), "tick rate 25"));

        getLogger().info("AdminPanelBridge API listening on " + getConfig().getString("api.host") + ":" + getConfig().getInt("api.port"));
    }

    @Override
    public void onDisable() {
        if (consoleCapture != null) consoleCapture.detach();
        if (apiServer != null) apiServer.stop();
        if (heatmapTracker != null) heatmapTracker.shutdown();
        if (rankAnimator != null) rankAnimator.stop();
        if (zombieRange != null) zombieRange.stop();
        if (aquaticLife != null) aquaticLife.stop();
    }

    private void ensureApiToken() {
        String token = getConfig().getString("api.token", "");
        if (token == null || token.isBlank()) {
            byte[] bytes = new byte[32];
            new SecureRandom().nextBytes(bytes);
            token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
            getConfig().set("api.token", token);
            saveConfig();
            getLogger().warning("Generated new API token. Copy config.yml api.token into the web server .env as PLUGIN_API_TOKEN.");
        }
    }

    public ApiServer getApiServer() {
        return apiServer;
    }

    public WsHub getWsHub() {
        return wsHub;
    }

    public TokenManager getTokenManager() {
        return tokenManager;
    }

    public LuckPermsHook getLuckPermsHook() {
        return luckPermsHook;
    }

    public VaultHook getVaultHook() {
        return vaultHook;
    }

    public HealthDisplay getHealthDisplay() {
        return healthDisplay;
    }

    public ChatModeration getChatModeration() {
        return chatModeration;
    }

    public AntiCheat getAntiCheat() {
        return antiCheat;
    }

    public AiModeration getAiModeration() {
        return aiModeration;
    }

    public DdosProtection getDdosProtection() {
        return ddosProtection;
    }

    public XRayWatch getXRayWatch() {
        return xRayWatch;
    }

    public MaintenanceMode getMaintenanceMode() {
        return maintenanceMode;
    }

    public TelegramNotifier getTelegramNotifier() {
        return telegramNotifier;
    }

    public DupeWatch getDupeWatch() {
        return dupeWatch;
    }

    public HeatmapTracker getHeatmapTracker() {
        return heatmapTracker;
    }

    public HubManager getHubManager() {
        return hubManager;
    }

    public CheckMode getCheckMode() {
        return checkMode;
    }

    public ZombieRange getZombieRange() {
        return zombieRange;
    }

    public java.util.List<String> getConsoleCaptureSnapshot() {
        return consoleCapture.snapshot();
    }
}
