package com.adminpanel.overlay;

import com.cinemamod.mcef.MCEF;
import com.cinemamod.mcef.MCEFBrowser;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import org.jetbrains.annotations.NotNull;

/**
 * Full-screen in-game overlay embedding the web admin panel via MCEF.
 * Adapted from MCEF's own ExampleScreen (Keksuccino fork, 1.21.11 branch), stripped of the
 * address/nav bar since we always point at one fixed local panel URL.
 */
public class AdminPanelOverlayScreen extends Screen {

    // The panel runs locally alongside the Minecraft client on the same machine (Vite dev server).
    private static final String PANEL_URL = "http://localhost:5173";
    private static final int FRAME_MARGIN = 24;
    private static final int CLOSE_BUTTON_SIZE = 20;

    private MCEFBrowser browser;
    private Button closeButton;
    private Button reloadButton;

    public AdminPanelOverlayScreen(Component component) {
        super(component);
    }

    @Override
    protected void init() {
        super.init();
        if (browser == null) {
            browser = MCEF.createBrowser(PANEL_URL, true);
        }

        closeButton = addRenderableWidget(
                Button.builder(Component.literal("X"), (button) -> onClose())
                        .bounds(width - FRAME_MARGIN - CLOSE_BUTTON_SIZE, 4, CLOSE_BUTTON_SIZE, CLOSE_BUTTON_SIZE)
                        .build()
        );
        reloadButton = addRenderableWidget(
                Button.builder(Component.literal("R"), (button) -> browser.reload())
                        .bounds(width - FRAME_MARGIN - CLOSE_BUTTON_SIZE * 2 - 4, 4, CLOSE_BUTTON_SIZE, CLOSE_BUTTON_SIZE)
                        .build()
        );

        resizeBrowser();
    }

    private int getBrowserX() {
        return FRAME_MARGIN;
    }

    private int getBrowserY() {
        return FRAME_MARGIN + CLOSE_BUTTON_SIZE + 6;
    }

    private int getBrowserWidth() {
        return Math.max(1, width - FRAME_MARGIN * 2);
    }

    private int getBrowserHeight() {
        return Math.max(1, height - getBrowserY() - FRAME_MARGIN);
    }

    private boolean isInBrowserBounds(double x, double y) {
        int bx = getBrowserX();
        int by = getBrowserY();
        return x >= bx && y >= by && x < (bx + getBrowserWidth()) && y < (by + getBrowserHeight());
    }

    private int mouseX(double x) {
        return (int) ((x - getBrowserX()) * minecraft.getWindow().getGuiScale());
    }

    private int mouseY(double y) {
        return (int) ((y - getBrowserY()) * minecraft.getWindow().getGuiScale());
    }

    private void resizeBrowser() {
        if (browser != null) {
            browser.resize((int) (getBrowserWidth() * minecraft.getWindow().getGuiScale()), (int) (getBrowserHeight() * minecraft.getWindow().getGuiScale()));
        }
    }

    @Override
    public void resize(int i, int j) {
        super.resize(i, j);
        resizeBrowser();
    }

    @Override
    public void onClose() {
        if (browser != null) browser.close();
        super.onClose();
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void render(@NotNull GuiGraphics guiGraphics, int mouseX, int mouseY, float partial) {
        guiGraphics.fill(0, 0, width, height, 0xC0000000);
        super.render(guiGraphics, mouseX, mouseY, partial);
        if (browser != null && browser.isTextureReady()) {
            renderBrowserTexture(guiGraphics);
        }
    }

    private void renderBrowserTexture(GuiGraphics guiGraphics) {
        Identifier textureLocation = browser.getTextureIdentifier();
        if (textureLocation == null) return;

        int w = getBrowserWidth();
        int h = getBrowserHeight();
        guiGraphics.blit(RenderPipelines.GUI_TEXTURED, textureLocation, getBrowserX(), getBrowserY(), 0.0F, 0.0F, w, h, w, h);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDoubleClick) {
        if (super.mouseClicked(event, isDoubleClick)) return true;
        if (!isInBrowserBounds(event.x(), event.y())) return false;
        browser.sendMousePress(mouseX(event.x()), mouseY(event.y()), event.button());
        browser.setFocus(true);
        return true;
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (super.mouseReleased(event)) return true;
        browser.sendMouseRelease(mouseX(event.x()), mouseY(event.y()), event.button());
        browser.setFocus(true);
        return true;
    }

    @Override
    public void mouseMoved(double mouseX, double mouseY) {
        if (browser != null && isInBrowserBounds(mouseX, mouseY)) {
            browser.sendMouseMove(this.mouseX(mouseX), this.mouseY(mouseY));
        }
        super.mouseMoved(mouseX, mouseY);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
        if (super.mouseScrolled(mouseX, mouseY, scrollX, scrollY)) return true;
        if (!isInBrowserBounds(mouseX, mouseY)) return false;
        browser.sendMouseWheel(this.mouseX(mouseX), this.mouseY(mouseY), scrollY, 0);
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (super.keyPressed(event)) return true;
        browser.sendKeyPress(event.key(), event.scancode(), event.modifiers());
        browser.setFocus(true);
        return true;
    }

    @Override
    public boolean keyReleased(KeyEvent event) {
        if (super.keyReleased(event)) return true;
        browser.sendKeyRelease(event.key(), event.scancode(), event.modifiers());
        browser.setFocus(true);
        return true;
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (super.charTyped(event)) return true;
        if (event.codepoint() == (char) 0) return false;
        browser.sendKeyTyped((char) event.codepoint(), event.modifiers());
        browser.setFocus(true);
        return true;
    }
}
