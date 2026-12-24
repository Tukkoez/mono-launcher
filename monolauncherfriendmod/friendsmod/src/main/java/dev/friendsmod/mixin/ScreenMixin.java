package dev.friendsmod.mixin;

import dev.friendsmod.ui.MonoUi;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.screen.TitleScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Lets the Mono menu keybind work on the title screen too. Vanilla only fires
 * key bindings while no screen is open (or on the game menu), and TitleScreen
 * inherits keyPressed from Screen without overriding it.
 */
@Mixin(Screen.class)
public abstract class ScreenMixin {
    @Inject(method = "keyPressed", at = @At("HEAD"), cancellable = true)
    private void friendsmod$titleMenuKey(int keyCode, int scanCode, int modifiers, CallbackInfoReturnable<Boolean> cir) {
        if ((Object) this instanceof TitleScreen && MonoUi.handleTitleKeyPressed(keyCode, scanCode)) {
            cir.setReturnValue(true);
        }
    }
}
