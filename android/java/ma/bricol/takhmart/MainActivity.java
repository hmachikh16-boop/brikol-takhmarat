package ma.bricol.takhmart;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * بريكول تخمارت — تطبيق الهاتف.
 * واجهة محلية (assets/launcher.html) كتختار السيرفر، ومن بعد كتحمّل التطبيق من السيرفر.
 */
public class MainActivity extends Activity {

    private static final String PREFS = "bricol";
    private static final String KEY_SERVER = "server_url";

    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        setContentView(webView, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);

        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme();
                if (scheme.equals("file")) {
                    return false; // الملفات المحلية ديال التطبيق (assets)
                }
                if (scheme.equals("http") || scheme.equals("https")) {
                    String server = getServerUrl();
                    if (server != null && uri.toString().startsWith(server)) {
                        return false; // خليه داخل التطبيق
                    }
                    openExternally(uri);
                    return true;
                }
                openExternally(uri);
                return true;
            }
        });

        webView.loadUrl("file:///android_asset/launcher.html");
    }

    private String getServerUrl() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String url = prefs.getString(KEY_SERVER, null);
        return url == null || url.isEmpty() ? null : url;
    }

    private void openExternally(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception e) {
            Toast.makeText(this, "ما لقيناش تطبيق يفتح هاد الرابط", Toast.LENGTH_SHORT).show();
        }
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        BufferedReader reader = new BufferedReader(new InputStreamReader(in, "UTF-8"));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = reader.readLine()) != null) sb.append(line).append('\n');
        reader.close();
        return sb.toString();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    /** الجسر بين الواجهة المحلية وأندرويد. */
    public class Bridge {

        @JavascriptInterface
        public String getServerUrl() {
            String url = MainActivity.this.getServerUrl();
            return url == null ? "" : url;
        }

        @JavascriptInterface
        public void setServerUrl(String url) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_SERVER, url).apply();
        }

        @JavascriptInterface
        public String getAppVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "1.0.0";
            }
        }

        @JavascriptInterface
        public void openUrl(String url) {
            openExternally(Uri.parse(url));
        }

        /** كيحل التطبيق المضمّن فالـ APK (بلا سيرفر). */
        @JavascriptInterface
        public void openLocalApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    webView.loadUrl("file:///android_asset/web/index.html");
                }
            });
        }

        /**
         * طلب HTTP عام من داخل الواجهة (GET/POST/PATCH/DELETE).
         * كيرجع JSON: {"status": 200, "body": "..."} أو null إلا فشل الاتصال.
         */
        @JavascriptInterface
        public String httpRequest(String urlStr, String method, String body) {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(5000);
                conn.setReadTimeout(6000);
                conn.setRequestMethod(method == null || method.isEmpty() ? "GET" : method);
                if (body != null && body.length() > 0 && !"GET".equalsIgnoreCase(method)) {
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    byte[] out = body.getBytes("UTF-8");
                    conn.setFixedLengthStreamingMode(out.length);
                    conn.getOutputStream().write(out);
                }
                int code = conn.getResponseCode();
                InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String text = readAll(in);
                org.json.JSONObject obj = new org.json.JSONObject();
                obj.put("status", code);
                obj.put("body", text);
                return obj.toString();
            } catch (Exception e) {
                return null;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        /** كيرجع JSON ديال /api/version ولا null. */
        @JavascriptInterface
        public String checkServer(String baseUrl) {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(baseUrl + "/api/version");
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                conn.setRequestMethod("GET");
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) return null;
                InputStream in = conn.getInputStream();
                BufferedReader reader = new BufferedReader(new InputStreamReader(in, "UTF-8"));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) sb.append(line);
                reader.close();
                return sb.toString();
            } catch (Exception e) {
                return null;
            } finally {
                if (conn != null) conn.disconnect();
            }
        }
    }
}
