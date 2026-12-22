package com.satsang.artofliving;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final String VIRTUAL_HOST = "satsang.app.local";
    private static final String START_URL = "https://" + VIRTUAL_HOST + "/index.html";
    private static final String OFFLINE_PREFIX = "/offline/";

    private WebView webView;
    private FrameLayout rootContainer;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private final ExecutorService downloadPool = Executors.newFixedThreadPool(2);

    private File getOfflineDir() {
        File dir = new File(getFilesDir(), "offline_audio");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private String sanitizeId(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("[^A-Za-z0-9_-]", "");
    }

    public class SatsangBridge {

        @JavascriptInterface
        public void setKeepScreenOn(final boolean enable) {
            runOnUiThread(() -> {
                if (enable) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void setStatusBarTheme(final String theme) {
            runOnUiThread(() -> applySystemBars("evening".equals(theme)));
        }

        @JavascriptInterface
        public void openInYouTube(final String videoId) {
            final String cleanId = sanitizeId(videoId);
            if (cleanId.isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    Intent appIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("vnd.youtube:" + cleanId));
                    appIntent.setPackage("com.google.android.youtube");
                    appIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(appIntent);
                } catch (Exception ignored) {
                    try {
                        Intent webIntent = new Intent(
                                Intent.ACTION_VIEW,
                                Uri.parse("https://www.youtube.com/watch?v=" + cleanId));
                        webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(webIntent);
                    } catch (Exception ignored2) {
                    }
                }
            });
        }

        @JavascriptInterface
        public String listOfflineAudio() {
            JSONObject out = new JSONObject();
            File[] files = getOfflineDir().listFiles();
            if (files != null) {
                for (File f : files) {
                    if (f.isFile() && f.length() > 0 && f.getName().endsWith(".audio")) {
                        String id = f.getName().substring(0, f.getName().length() - 6);
                        try {
                            JSONObject meta = new JSONObject();
                            meta.put("url", "https://" + VIRTUAL_HOST + OFFLINE_PREFIX + id);
                            meta.put("savedAt", f.lastModified());
                            out.put(id, meta);
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
            return out.toString();
        }

        @JavascriptInterface
        public void downloadOfficialAudio(final String id, final String audioUrl, final String title) {
            final String cleanId = sanitizeId(id);
            if (cleanId.isEmpty() || audioUrl == null || !audioUrl.startsWith("https://")) {
                notifyDownloadResult(cleanId, false, "Invalid official audio URL");
                return;
            }
            String low = audioUrl.toLowerCase();
            // Strictly respect YouTube Terms: never download or rip from YouTube hosts
            if (low.contains("youtube.com") || low.contains("youtu.be") || low.contains("googlevideo.com")) {
                notifyDownloadResult(cleanId, false, "YouTube audio must be downloaded inside the official YouTube app");
                return;
            }

            downloadPool.execute(() -> {
                File tmp = new File(getOfflineDir(), cleanId + ".part");
                File dest = new File(getOfflineDir(), cleanId + ".audio");
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(audioUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setInstanceFollowRedirects(true);
                    conn.setRequestProperty("User-Agent", "SatsangAndroid/1.0");
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        throw new IOException("HTTP " + code);
                    }
                    try (InputStream in = conn.getInputStream();
                         FileOutputStream out = new FileOutputStream(tmp)) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            out.write(buf, 0, n);
                        }
                    }
                    if (!tmp.renameTo(dest)) {
                        throw new IOException("Could not save audio file");
                    }
                    notifyDownloadResult(cleanId, true, "https://" + VIRTUAL_HOST + OFFLINE_PREFIX + cleanId);
                } catch (Exception e) {
                    if (tmp.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        tmp.delete();
                    }
                    notifyDownloadResult(cleanId, false, e.getMessage() != null ? e.getMessage() : "Download failed");
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }

        @JavascriptInterface
        public boolean deleteOfficialAudio(final String id) {
            final String cleanId = sanitizeId(id);
            if (cleanId.isEmpty()) return false;
            File dest = new File(getOfflineDir(), cleanId + ".audio");
            return !dest.exists() || dest.delete();
        }
    }

    private void notifyDownloadResult(final String id, final boolean ok, final String payload) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String js = "if (window.__satsangOnDownloadResult) { window.__satsangOnDownloadResult("
                    + JSONObject.quote(id) + ", " + (ok ? "true" : "false") + ", "
                    + JSONObject.quote(payload) + "); }";
            webView.evaluateJavascript(js, null);
        });
    }

    private void applySystemBars(boolean isDark) {
        Window win = getWindow();
        int bgColor = Color.parseColor(isDark ? "#14100D" : "#FAF6F0");
        win.setStatusBarColor(bgColor);
        win.setNavigationBarColor(bgColor);
        if (rootContainer != null) rootContainer.setBackgroundColor(bgColor);
        if (webView != null) webView.setBackgroundColor(bgColor);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController ctrl = win.getInsetsController();
            if (ctrl != null) {
                int lightFlags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                ctrl.setSystemBarsAppearance(isDark ? 0 : lightFlags, lightFlags);
            }
        } else {
            @SuppressWarnings("deprecation")
            int vis = win.getDecorView().getSystemUiVisibility();
            if (isDark) {
                vis &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            } else {
                vis |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
            @SuppressWarnings("deprecation")
            int finalVis = vis;
            win.getDecorView().setSystemUiVisibility(finalVis);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        rootContainer = new FrameLayout(this);
        rootContainer.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        webView = new WebView(this);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        rootContainer.addView(webView);
        setContentView(rootContainer);
        applySystemBars(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString().replace("; wv", ""));

        webView.addJavascriptInterface(new SatsangBridge(), "SatsangAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) {
                    String path = uri.getPath();
                    if (path != null && path.startsWith(OFFLINE_PREFIX)) {
                        return serveOfflineAudio(path.substring(OFFLINE_PREFIX.length()));
                    }
                    return serveBundledAsset(path);
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
                if (VIRTUAL_HOST.equals(host)) {
                    return false;
                }
                if ((host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com"))
                        && uri.getPath() != null && uri.getPath().startsWith("/embed")) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                webView.setVisibility(View.GONE);
                rootContainer.addView(view, new FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT));
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                applyFullscreenBars(true);
            }

            @Override
            public void onHideCustomView() {
                if (customView != null) {
                    rootContainer.removeView(customView);
                    customView = null;
                }
                if (customViewCallback != null) {
                    customViewCallback.onCustomViewHidden();
                    customViewCallback = null;
                }
                webView.setVisibility(View.VISIBLE);
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                applyFullscreenBars(false);
            }
        });

        webView.loadUrl(START_URL);
    }

    private WebResourceResponse serveOfflineAudio(String rawId) {
        String id = sanitizeId(rawId);
        File file = new File(getOfflineDir(), id + ".audio");
        if (!file.exists() || !file.isFile()) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                    new ByteArrayInputStream("Not found".getBytes()));
        }
        try {
            Map<String, String> headers = new HashMap<>();
            headers.put("Accept-Ranges", "bytes");
            headers.put("Cache-Control", "no-store");
            return new WebResourceResponse("audio/mpeg", null, 200, "OK", headers, new FileInputStream(file));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 500, "Error", null,
                    new ByteArrayInputStream("Error".getBytes()));
        }
    }

    private WebResourceResponse serveBundledAsset(String rawPath) {
        String path = (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath))
                ? "index.html"
                : rawPath.replaceFirst("^/+", "");

        if (path.contains("..")) {
            return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", null,
                    new ByteArrayInputStream("Forbidden".getBytes()));
        }

        try {
            InputStream stream = getAssets().open(path);
            String mime = guessMime(path);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-cache");
            return new WebResourceResponse(mime, "utf-8", 200, "OK", headers, stream);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                    new ByteArrayInputStream("Not found".getBytes()));
        }
    }

    private String guessMime(String path) {
        String low = path.toLowerCase();
        if (low.endsWith(".html")) return "text/html";
        if (low.endsWith(".css")) return "text/css";
        if (low.endsWith(".js")) return "application/javascript";
        if (low.endsWith(".json") || low.endsWith(".webmanifest")) return "application/json";
        if (low.endsWith(".png")) return "image/png";
        if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
        if (low.endsWith(".svg")) return "image/svg+xml";
        if (low.endsWith(".webp")) return "image/webp";
        return "application/octet-stream";
    }

    private void applyFullscreenBars(boolean fullscreen) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {
                if (fullscreen) {
                    ctrl.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    ctrl.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                } else {
                    ctrl.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                }
            }
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (customView != null && webView.getWebChromeClient() != null) {
            webView.getWebChromeClient().onHideCustomView();
            return;
        }
        webView.evaluateJavascript("window.__satsangHandleBack ? window.__satsangHandleBack() : false", value -> {
            if (!"true".equals(value)) {
                runOnUiThread(() -> MainActivity.super.onBackPressed());
            }
        });
    }

    @Override
    protected void onDestroy() {
        downloadPool.shutdownNow();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
