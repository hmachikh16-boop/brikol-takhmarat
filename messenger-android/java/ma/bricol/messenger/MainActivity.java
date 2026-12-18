package ma.bricol.messenger;

import android.app.Activity;
import android.app.ProgressDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * بريكول تخمارت — تطبيق الهاتف.
 * الواجهة مضمّنة (assets/web) والداتا كتجي من السحابة (Supabase).
 */
public class MainActivity extends Activity {

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int FILE_CHOOSER_REQUEST = 1001;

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
                openExternally(uri);
                return true;
            }
        });

        // اختيار الصور من الهاتف (رفع صور الأعمال والمنتجات)
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "ما لقيناش تطبيق نختارو منو الصورة", Toast.LENGTH_LONG).show();
                    return false;
                }
            }
        });

        webView.loadUrl(startUrl());

        // إذن الإشعارات + خدمة الخلفية (باش توصل الرسائل حتى والتطبيق مسدود)
        if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 11);
        }
        Intent service = new Intent(this, ChatService.class);
        if (android.os.Build.VERSION.SDK_INT >= 26) startForegroundService(service);
        else startService(service);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{ data.getData() };
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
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

    /** الرابط اللي كيتحل: messenger.html مع بارامترات الدعوة (rassil://chat?ref=...) */
    private String startUrl() {
        String query = "";
        Intent intent = getIntent();
        if (intent != null && intent.getData() != null && intent.getData().getQuery() != null) {
            query = "?" + intent.getData().getQuery();
        }
        return "file:///android_asset/web/messenger.html" + query;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (webView != null) webView.loadUrl(startUrl());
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

        /** كيتسجل معرّف الهاتف وإعدادات السحابة باش خدمة الخلفية تعرف تقلب على الرسائل. */
        @JavascriptInterface
        public void setDeviceId(String id) {
            getSharedPreferences("rassil", MODE_PRIVATE).edit().putString("device_id", id == null ? "" : id).apply();
        }

        @JavascriptInterface
        public void setCloudConfig(String url, String key) {
            getSharedPreferences("rassil", MODE_PRIVATE).edit()
                    .putString("cloud_url", url == null ? "" : url)
                    .putString("cloud_key", key == null ? "" : key)
                    .apply();
        }

        @JavascriptInterface
        public void openUrl(String url) {
            openExternally(Uri.parse(url));
        }

        /** كيحل التطبيق المضمّن فالـ APK. */
        @JavascriptInterface
        public void openLocalApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    webView.loadUrl("file:///android_asset/web/messenger.html");
                }
            });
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
    }
}
