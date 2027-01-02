package app.taktikin.vtuber;

import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Rational;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    private volatile boolean keepAwakeRequested = false;
    private volatile boolean secureScreenRequested = false;
    private volatile boolean systemPipAutoEnabled = true;
    private volatile int pipAspectWidth = 3;
    private volatile int pipAspectHeight = 4;
    private volatile String pipShapeName = "normal";
    private volatile int pipSizeDp = 120;
    private volatile String systemBarColorHex = "#0F1115";
    private PowerManager.WakeLock liveWakeLock;

    private final class TaktikinNativeBridge {
        @JavascriptInterface
        public void setKeepAwake(boolean enabled) {
            keepAwakeRequested = enabled;
            runOnUiThread(() -> applyKeepAwakeState(enabled));
        }

        @JavascriptInterface
        public void setSecureScreen(boolean enabled) {
            secureScreenRequested = enabled;
            runOnUiThread(() -> applySecureScreenState(enabled));
        }

        @JavascriptInterface
        public void setSystemBarColor(String hexColor) {
            if (hexColor == null || !hexColor.matches("^#[0-9A-Fa-f]{6}$")) {
                return;
            }
            systemBarColorHex = hexColor;
            runOnUiThread(() -> applySystemBarColor(hexColor));
        }

        @JavascriptInterface
        public boolean isSystemPipSupported() {
            return isPipAvailable();
        }

        @JavascriptInterface
        public void setSystemPipAuto(boolean enabled) {
            systemPipAutoEnabled = enabled;
            runOnUiThread(() -> applyAutoPipParams());
        }

        @JavascriptInterface
        public void setPipAspectRatio(int width, int height) {
            updatePipAspectRatio(width, height);
            runOnUiThread(() -> applyAutoPipParams());
        }

        @JavascriptInterface
        public boolean enterSystemPip(int width, int height) {
            if (!isPipAvailable()) {
                return false;
            }
            updatePipAspectRatio(width, height);
            runOnUiThread(() -> enterNativePipMode());
            return true;
        }

        @JavascriptInterface
        public boolean hasOverlayPermission() {
            return canDrawOverlayWindows();
        }

        @JavascriptInterface
        public void requestOverlayPermission() {
            runOnUiThread(() -> openOverlayPermissionSettings());
        }

        @JavascriptInterface
        public boolean isFloatingOverlayActive() {
            return FloatingPipOverlayService.isRunning();
        }

        @JavascriptInterface
        public void setPipConfig(String shape, int sizeDp) {
            pipShapeName = normalizeOverlayShape(shape);
            pipSizeDp = Math.max(56, Math.min(240, sizeDp));
            if (FloatingPipOverlayService.isRunning()) {
                runOnUiThread(() -> updateFloatingOverlayConfigInternal(pipShapeName, pipSizeDp));
            }
        }

        @JavascriptInterface
        public String startFloatingOverlayPip(String shape, int sizeDp, boolean minimizeApp) {
            pipShapeName = normalizeOverlayShape(shape);
            pipSizeDp = Math.max(56, Math.min(240, sizeDp));
            if (!canDrawOverlayWindows()) {
                runOnUiThread(() -> openOverlayPermissionSettings());
                return "permission_required";
            }
            runOnUiThread(() -> startFloatingOverlayInternal(pipShapeName, pipSizeDp, minimizeApp));
            return "started";
        }

        @JavascriptInterface
        public void stopFloatingOverlayPip() {
            runOnUiThread(() -> stopFloatingOverlayInternal());
        }

        @JavascriptInterface
        public void pushOverlayFrame(String base64Payload) {
            FloatingPipOverlayService.pushBase64Frame(base64Payload);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        FloatingPipOverlayService.setStateListener(() -> notifyNativeOverlayChanged(false));
        if (this.bridge != null) {
            if (this.bridge.getWebView() != null) {
                this.bridge.getWebView().addJavascriptInterface(
                    new TaktikinNativeBridge(),
                    "TaktikinNativeBridge"
                );
            }
            this.bridge.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    super.onReceivedError(view, request, error);
                    if (request != null && request.isForMainFrame()) {
                        fallbackToOfflineBundle(view, request);
                    }
                }

                @Override
                public void onReceivedHttpError(
                    WebView view,
                    WebResourceRequest request,
                    WebResourceResponse errorResponse
                ) {
                    super.onReceivedHttpError(view, request, errorResponse);
                    if (
                        request != null &&
                        request.isForMainFrame() &&
                        errorResponse != null &&
                        errorResponse.getStatusCode() >= 400
                    ) {
                        fallbackToOfflineBundle(view, request);
                    }
                }
            });
        }
    }

    private void applyKeepAwakeState(boolean enabled) {
        try {
            if (enabled) {
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                if (liveWakeLock == null) {
                    PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                    if (pm != null) {
                        liveWakeLock = pm.newWakeLock(
                            PowerManager.PARTIAL_WAKE_LOCK,
                            "Taktikin:LiveWakeLock"
                        );
                        liveWakeLock.setReferenceCounted(false);
                    }
                }
                if (liveWakeLock != null && !liveWakeLock.isHeld()) {
                    // 4-hour safety timeout prevents runaway battery drain if process exits unexpectedly
                    liveWakeLock.acquire(4 * 60 * 60 * 1000L);
                }
            } else {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                if (liveWakeLock != null && liveWakeLock.isHeld()) {
                    liveWakeLock.release();
                }
            }
        } catch (Exception ignored) {
            // ignore wake lock errors on restricted devices
        }
    }

    private void applySecureScreenState(boolean enabled) {
        try {
            if (enabled) {
                getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
        } catch (Exception ignored) {
            // ignore flag errors on restricted devices
        }
    }

    private void applySystemBarColor(String hexColor) {
        try {
            int color = Color.parseColor(hexColor);
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().setBackgroundColor(color);
            }
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
        } catch (Exception ignored) {
            // ignore color parse or window errors
        }
    }

    private boolean isPipAvailable() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return false;
        }
        try {
            PackageManager pm = getPackageManager();
            return pm != null && pm.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void updatePipAspectRatio(int width, int height) {
        if (width <= 0 || height <= 0) {
            pipAspectWidth = 3;
            pipAspectHeight = 4;
            return;
        }
        double ratio = (double) width / (double) height;
        double minRatio = 100.0 / 239.0; // Android PiP minimum ratio ~0.4184
        double maxRatio = 239.0 / 100.0; // Android PiP maximum ratio ~2.39
        if (ratio < minRatio) {
            pipAspectWidth = 100;
            pipAspectHeight = 239;
        } else if (ratio > maxRatio) {
            pipAspectWidth = 239;
            pipAspectHeight = 100;
        } else {
            pipAspectWidth = Math.min(2390, Math.max(100, (int) Math.round(ratio * 1000.0)));
            pipAspectHeight = 1000;
        }
    }

    private String normalizeOverlayShape(String shape) {
        if ("circle".equals(shape) || "square".equals(shape)) {
            return shape;
        }
        return "normal";
    }

    private boolean canDrawOverlayWindows() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        try {
            return Settings.canDrawOverlays(this);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void openOverlayPermissionSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return;
        }
        try {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception ignored) {
            try {
                Intent fallback = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(fallback);
            } catch (Exception ignored2) {
                // ignore if settings intent unavailable
            }
        }
    }

    private void startFloatingOverlayInternal(String shape, int sizeDp, boolean minimizeApp) {
        if (!canDrawOverlayWindows()) {
            return;
        }
        try {
            Intent intent = new Intent(this, FloatingPipOverlayService.class);
            intent.setAction(FloatingPipOverlayService.ACTION_START);
            intent.putExtra(FloatingPipOverlayService.EXTRA_SHAPE, normalizeOverlayShape(shape));
            intent.putExtra(
                FloatingPipOverlayService.EXTRA_SIZE_DP,
                Math.max(56, Math.min(240, sizeDp))
            );
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent);
            } else {
                startService(intent);
            }
            notifyNativeOverlayChanged(true);
            if (minimizeApp) {
                moveTaskToBack(true);
            }
        } catch (Exception ignored) {
            // fallback gracefully if OS rejects foreground service start
        }
    }

    private void updateFloatingOverlayConfigInternal(String shape, int sizeDp) {
        if (!FloatingPipOverlayService.isRunning()) {
            return;
        }
        try {
            Intent intent = new Intent(this, FloatingPipOverlayService.class);
            intent.setAction(FloatingPipOverlayService.ACTION_UPDATE);
            intent.putExtra(FloatingPipOverlayService.EXTRA_SHAPE, normalizeOverlayShape(shape));
            intent.putExtra(
                FloatingPipOverlayService.EXTRA_SIZE_DP,
                Math.max(56, Math.min(240, sizeDp))
            );
            startService(intent);
        } catch (Exception ignored) {
            // ignore
        }
    }

    private void stopFloatingOverlayInternal() {
        try {
            stopService(new Intent(this, FloatingPipOverlayService.class));
        } catch (Exception ignored) {
            // ignore
        }
        notifyNativeOverlayChanged(false);
    }

    private PictureInPictureParams buildPipParams() {
        PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder()
            .setAspectRatio(new Rational(pipAspectWidth, pipAspectHeight));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // When draggable overlay permission is granted, onUserLeaveHint launches the
            // freely draggable FloatingPipOverlayService instead of rigid OS corner PiP.
            builder.setAutoEnterEnabled(systemPipAutoEnabled && !canDrawOverlayWindows());
            builder.setSeamlessResizeEnabled(true);
        }
        return builder.build();
    }

    private void applyAutoPipParams() {
        if (!isPipAvailable() || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        try {
            setPictureInPictureParams(buildPipParams());
        } catch (Exception ignored) {
            // ignore if device disallows PiP updates in current state
        }
    }

    private void enterNativePipMode() {
        if (!isPipAvailable() || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        if (isInPictureInPictureMode()) {
            return;
        }
        try {
            enterPictureInPictureMode(buildPipParams());
        } catch (Exception ignored) {
            // ignore if OS blocks PiP (e.g., user revoked permission in system settings)
        }
    }

    private void notifyNativePipChanged(boolean isInPip) {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.post(() -> {
                if (isInPip) {
                    webView.resumeTimers();
                }
                webView.evaluateJavascript(
                    "window.__taktikinOnNativePipChange && window.__taktikinOnNativePipChange(" +
                    (isInPip ? "true" : "false") +
                    ");",
                    null
                );
            });
        }
    }

    private void notifyNativeOverlayChanged(boolean active) {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.post(() -> {
                if (active) {
                    webView.resumeTimers();
                }
                webView.evaluateJavascript(
                    "window.__taktikinOnNativeOverlayChange && window.__taktikinOnNativeOverlayChange(" +
                    (active ? "true" : "false") +
                    ");",
                    null
                );
            });
        }
    }

    private void notifyOverlayPermissionState() {
        boolean granted = canDrawOverlayWindows();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.post(() ->
                webView.evaluateJavascript(
                    "window.__taktikinOnOverlayPermissionResult && window.__taktikinOnOverlayPermissionResult(" +
                    (granted ? "true" : "false") +
                    ");",
                    null
                )
            );
        }
    }

    private void fallbackToOfflineBundle(WebView view, WebResourceRequest request) {
        if (this.bridge == null || view == null) {
            return;
        }
        String localUrl = this.bridge.getLocalUrl();
        String failingUrl = request.getUrl() != null ? request.getUrl().toString() : "";
        if (localUrl != null && !failingUrl.startsWith(localUrl)) {
            view.post(() -> view.loadUrl(localUrl + "/?ota_fallback=1"));
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setBackgroundColor(Color.parseColor("#0F1115"));
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
            settings.setDomStorageEnabled(true);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true);
        }
        applyKeepAwakeState(keepAwakeRequested);
        applySecureScreenState(secureScreenRequested);
        applySystemBarColor(systemBarColorHex);
        applyAutoPipParams();
    }

    private void flushPresets() {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().evaluateJavascript(
                "window.__taktikinFlushPresets && window.__taktikinFlushPresets();",
                null
            );
        }
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
            // ignore cookie flush errors
        }
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (!systemPipAutoEnabled) {
            return;
        }
        if (canDrawOverlayWindows()) {
            if (!FloatingPipOverlayService.isRunning()) {
                startFloatingOverlayInternal(pipShapeName, pipSizeDp, false);
            }
            return;
        }
        // Fallback when overlay permission isn't granted yet: Android 8–11 OS PiP
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            Build.VERSION.SDK_INT < Build.VERSION_CODES.S &&
            isPipAvailable() &&
            !isInPictureInPictureMode()
        ) {
            enterNativePipMode();
        }
    }

    @Override
    public void onPictureInPictureModeChanged(
        boolean isInPictureInPictureMode,
        Configuration newConfig
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        notifyNativePipChanged(isInPictureInPictureMode);
    }

    @Override
    public void onResume() {
        super.onResume();
        applyAutoPipParams();
        notifyOverlayPermissionState();
        if (FloatingPipOverlayService.isRunning()) {
            stopFloatingOverlayInternal();
        }
    }

    @Override
    public void onPause() {
        flushPresets();
        super.onPause();
        if (
            FloatingPipOverlayService.isRunning() &&
            this.bridge != null &&
            this.bridge.getWebView() != null
        ) {
            WebView wv = this.bridge.getWebView();
            wv.onResume();
            wv.resumeTimers();
        }
    }

    @Override
    public void onStop() {
        flushPresets();
        super.onStop();
        if (
            FloatingPipOverlayService.isRunning() &&
            this.bridge != null &&
            this.bridge.getWebView() != null
        ) {
            WebView wv = this.bridge.getWebView();
            wv.onResume();
            wv.resumeTimers();
        }
    }

    @Override
    public void onDestroy() {
        applyKeepAwakeState(false);
        stopFloatingOverlayInternal();
        super.onDestroy();
    }
}
