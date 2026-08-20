package com.adminpanel.overlay;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.fml.common.Mod;
import net.neoforged.fml.event.lifecycle.FMLClientSetupEvent;
import net.neoforged.neoforge.client.event.ClientTickEvent;
import net.neoforged.neoforge.common.NeoForge;

@Mod(AdminPanelOverlayMod.MOD_ID)
public class AdminPanelOverlayMod {

    public static final String MOD_ID = "adminpaneloverlay";

    public static final KeyMapping OPEN_PANEL_KEY =
            new KeyMapping("key.adminpaneloverlay.open", InputConstants.KEY_O, KeyMapping.Category.MISC);

    public AdminPanelOverlayMod(IEventBus modEventBus) {
        modEventBus.addListener(this::clientSetup);
    }

    private void clientSetup(final FMLClientSetupEvent event) {
        NeoForge.EVENT_BUS.addListener(this::onClientTick);
    }

    private void onClientTick(ClientTickEvent.Post event) {
        if (OPEN_PANEL_KEY.isDown() && !(Minecraft.getInstance().screen instanceof AdminPanelOverlayScreen)) {
            Minecraft.getInstance().setScreen(new AdminPanelOverlayScreen(Component.literal("Admin Panel")));
        }
    }
}
