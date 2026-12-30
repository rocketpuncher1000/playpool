package com.cmosqueda.playpool.capacitor;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;
import android.view.Window;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Native half of PlayPool's WebView hardening. Capacitor loads plugins before it loads the first page,
 * so everything installed in load() applies to the very first document and every embed frame in it.
 */
@CapacitorPlugin(name = "PlayPoolNative")
public class PlayPoolNativePlugin extends Plugin {
    private static final String TAG = "PlayPoolShield";

    @Override
    public void load() {
        installNavigationGuard();
        installAdShield();
    }

    /**
     * Embeds must never be able to launch other apps or the browser. Capacitor's default client opens any
     * off-origin URL in an external app, which is exactly what ad redirects and pop-unders want.
     * Frames navigate on their own; the top frame may only stay on the app's own origin.
     */
    private void installNavigationGuard() {
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri url = request.getUrl();
                String scheme = url.getScheme();
                if ("data".equals(scheme) || "blob".equals(scheme) || "about".equals(scheme)) {
                    return super.shouldOverrideUrlLoading(view, request);
                }
                if ("https".equals(scheme) && "localhost".equals(url.getHost())) {
                    return super.shouldOverrideUrlLoading(view, request);
                }
                Log.i(TAG, "Blocked top-level navigation to " + url.getHost());
                return true;
            }
        });
    }

    /**
     * Injects PlayPool's ad shield (the same script the browser userscript uses) into every frame before
     * the page's own scripts run. The script announces itself to the app as the companion shield, which is
     * how the player knows it can relax the iframe sandbox. Without WebView support the app keeps the
     * strict sandbox.
     */
    private void installAdShield() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            Log.w(TAG, "WebView has no document-start script support; ad shield disabled");
            return;
        }
        try (InputStream in = getContext().getAssets().open("playpool-shield.user.js")) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            String script = new String(out.toByteArray(), StandardCharsets.UTF_8);
            WebViewCompat.addDocumentStartJavaScript(getBridge().getWebView(), script, Collections.singleton("*"));
            Log.i(TAG, "Ad shield registered");
        } catch (IOException | IllegalArgumentException e) {
            Log.e(TAG, "Could not install ad shield", e);
        }
    }

    /**
     * Opens the system "Cast screen" panel (Chromecast, Smart View, Miracast). The player is a third-party page in an
     * iframe whose stream the app can't hand to a receiver, so mirroring the screen is what works for every server.
     * Reports whether the device has such a screen so the web side can show manual steps when it doesn't.
     */
    @PluginMethod
    public void openCastSettings(final PluginCall call) {
        final JSObject result = new JSObject();
        getBridge().executeOnMainThread(() -> {
            String[] actions = new String[] {
                Settings.ACTION_CAST_SETTINGS,
                "android.settings.WIFI_DISPLAY_SETTINGS"
            };
            for (String action : actions) {
                try {
                    getActivity().startActivity(new Intent(action));
                    result.put("opened", true);
                    call.resolve(result);
                    return;
                } catch (ActivityNotFoundException | SecurityException e) {
                    Log.i(TAG, "No handler for " + action);
                }
            }
            result.put("opened", false);
            call.resolve(result);
        });
    }

    /**
     * Immersive mode for the player. Bars hidden this way stay hidden until the user swipes from the edge,
     * instead of coming back on the first tap, which is what the default behaviour does.
     */
    @PluginMethod
    public void setImmersive(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getBridge().executeOnMainThread(() -> {
            Window window = getActivity().getWindow();
            WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            if (on) {
                controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsetsCompat.Type.systemBars());
            } else {
                controller.show(WindowInsetsCompat.Type.systemBars());
            }
            call.resolve();
        });
    }
}
