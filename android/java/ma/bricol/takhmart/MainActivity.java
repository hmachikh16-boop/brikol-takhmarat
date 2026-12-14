package ma.bricol.takhmart;

import android.app.Activity;
import android.app.ProgressDialog;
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
import java.io.File;
import java.io.FileOutputStream;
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

    /** كيحمّل الـ APK الجديد وكيفتح المثبّت ديال أندرويد مباشرة (بلا متصفح). */
    private void downloadAndInstall(final String apkUrl, final ProgressDialog progress) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(apkUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(true);
            conn.connect();

            int total = conn.getContentLength();
            InputStream in = conn.getInputStream();
            File outFile = new File(getFilesDir(), ApkProvider.FILE_NAME);
            FileOutputStream out = new FileOutputStream(outFile);
            byte[] buffer = new byte[16384];
            int read;
            long done = 0;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
                done += read;
                if (total > 0) {
                    final int pct = (int) (done * 100 / total);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() { progress.setProgress(pct); }
                    });
                }
            }
            out.close();
            in.close();

            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    progress.dismiss();
                    installApk();
                }
            });
        } catch (Exception e) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    progress.dismiss();
                    Toast.makeText(MainActivity.this, "ما قدرناش نحملو التحديث. تحقق من الإنترنت وعاود.", Toast.LENGTH_LONG).show();
                }
            });
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void installApk() {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(Uri.parse(ApkProvider.UPDATE_URI), "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "ما لقيناش مثبّت التطبيقات", Toast.LENGTH_LONG).show();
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

        /** معرّف مجهول ديال الهاتف (ما كيبانش للمستخدم، بلا إذنات). */
        @JavascriptInterface
        public String getDeviceId() {
            try {
                String id = android.provider.Settings.Secure.getString(
                        getContentResolver(), android.provider.Settings.Secure.ANDROID_ID);
                return id == null ? "" : id;
            } catch (Exception e) {
                return "";
            }
        }

        @JavascriptInterface
        public void openUrl(String url) {
            openExternally(Uri.parse(url));
        }

        /** كيحمّل التحديث ويثبّتو من داخل التطبيق. */
        @JavascriptInterface
        public void installUpdate(final String apkUrl) {
            // الانتظار والواجهة كيتصنعو غير فالـ UI thread
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    final ProgressDialog progress = new ProgressDialog(MainActivity.this);
                    progress.setMessage("راه يحمّل التحديث...");
                    progress.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
                    progress.setMax(100);
                    progress.setCancelable(false);
                    progress.show();
                    new Thread(new Runnable() {
                        @Override
                        public void run() {
                            downloadAndInstall(apkUrl, progress);
                        }
                    }).start();
                }
            });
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
