package app.taktikin.vtuber;

import android.graphics.Color;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (this.bridge != null) {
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
    public void onPause() {
        flushPresets();
        super.onPause();
    }

    @Override
    public void onStop() {
        flushPresets();
        super.onStop();
    }
}
