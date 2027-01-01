package app.taktikin.vtuber;

import android.app.PictureInPictureParams;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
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
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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

    private PictureInPictureParams buildPipParams() {
        PictureInPictureParams.Builder builder = new PictureInPictureParams.Builder()
            .setAspectRatio(new Rational(pipAspectWidth, pipAspectHeight));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setAutoEnterEnabled(systemPipAutoEnabled);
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
        // Android 12+ uses setAutoEnterEnabled(true) natively; handle Android 8–11 here
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            Build.VERSION.SDK_INT < Build.VERSION_CODES.S &&
            systemPipAutoEnabled &&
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
    public void onPause() {
        flushPresets();
        super.onPause();
    }

    @Override
    public void onStop() {
        flushPresets();
        super.onStop();
    }

    @Override
    public void onDestroy() {
        applyKeepAwakeState(false);
        super.onDestroy();
    }
}
