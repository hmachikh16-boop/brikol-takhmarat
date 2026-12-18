package ma.bricol.messenger;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * خدمة فالخلفية: كتقلب على الرسائل الجديدة وكتعطي إشعار بصوت.
 */
public class ChatService extends Service {

    public static final String CHANNEL_ID = "rassil_messages";
    public static final String SERVICE_CHANNEL = "rassil_service";
    private static final int SERVICE_NOTIFY = 4100;
    private static final int MESSAGE_NOTIFY = 4101;
    private static final long INTERVAL = 10000;

    private Handler handler;
    private Runnable poller;
    private int lastCount = 0;
    private boolean firstRun = true;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannels();
        startForeground(SERVICE_NOTIFY, serviceNotification());

        handler = new Handler(Looper.getMainLooper());
        poller = new Runnable() {
            @Override
            public void run() {
                checkMessages();
                handler.postDelayed(this, INTERVAL);
            }
        };
        handler.post(poller);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (handler != null && poller != null) handler.removeCallbacks(poller);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences("rassil", MODE_PRIVATE);
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel messages = new NotificationChannel(CHANNEL_ID, "رسائل راسل الحرفي", NotificationManager.IMPORTANCE_HIGH);
        messages.setDescription("إشعارات الرسائل الجديدة بالصوت");
        messages.enableVibration(true);
        if (Build.VERSION.SDK_INT >= 30) messages.setAllowBubbles(true);
        nm.createNotificationChannel(messages);

        NotificationChannel service = new NotificationChannel(SERVICE_CHANNEL, "خدمة الرسائل", NotificationManager.IMPORTANCE_LOW);
        service.setDescription("باش توصلك الرسائل حتى والتطبيق مسدود");
        nm.createNotificationChannel(service);
    }

    private Notification.Builder baseBuilder(String channel) {
        if (Build.VERSION.SDK_INT >= 26) return new Notification.Builder(this, channel);
        return new Notification.Builder(this);
    }

    private Notification serviceNotification() {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
        return baseBuilder(SERVICE_CHANNEL)
                .setContentTitle("راسل الحرفي")
                .setContentText("راه يستقبل الرسائل فالخلفية")
                .setSmallIcon(android.R.drawable.ic_dialog_email)
                .setContentIntent(pi)
                .setOngoing(true)
                .build();
    }

    private void notifyNew(int count, String name, String last) {
        String title = name == null || name.isEmpty() ? "رسائل جديدة" : name;
        String text = last == null || last.isEmpty() ? ("عندك " + count + " رسالة ما قريتيهاش") : last;
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE);

        Notification.Builder b = baseBuilder(CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(text)
                .setSmallIcon(android.R.drawable.ic_dialog_email)
                .setContentIntent(pi)
                .setAutoCancel(true);

        // ستايل الرسائل (بحال ماسنجر)
        Notification.MessagingStyle style = new Notification.MessagingStyle("أنا");
        style.setConversationTitle(title);
        style.addMessage(text, System.currentTimeMillis(), title);
        b.setStyle(style);

        // فقاعة عائمة فوق التطبيقات (Android 11+)
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                int iconId = getResources().getIdentifier("icon", "drawable", getPackageName());
                Icon icon = Icon.createWithResource(getPackageName(), iconId);
                ShortcutManager sm = getSystemService(ShortcutManager.class);
                ShortcutInfo shortcut = new ShortcutInfo.Builder(this, "rassil_chat")
                        .setShortLabel("راسل الحرفي")
                        .setLongLabel("راسل الحرفي")
                        .setIcon(icon)
                        .build();
                sm.pushDynamicShortcut(shortcut);
                PendingIntent bubbleIntent = PendingIntent.getActivity(this, 2, open, PendingIntent.FLAG_IMMUTABLE);
                b.setBubbleMetadata(new Notification.BubbleMetadata.Builder(bubbleIntent, icon).setDesiredHeight(620).build());
            } catch (Exception e) {
                /* الفقاعات ماشي متوفرة */
            }
        }

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        nm.notify(MESSAGE_NOTIFY, b.build());
    }

    private void checkMessages() {
        final String device = prefs().getString("device_id", "");
        final String url = prefs().getString("cloud_url", "");
        final String key = prefs().getString("cloud_key", "");
        if (device == null || device.isEmpty() || url == null || url.isEmpty() || key == null || key.isEmpty()) return;

        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection c = null;
                try {
                    URL u = new URL(url + "/rest/v1/rpc/my_friends");
                    c = (HttpURLConnection) u.openConnection();
                    c.setRequestMethod("POST");
                    c.setConnectTimeout(8000);
                    c.setReadTimeout(8000);
                    c.setRequestProperty("apikey", key);
                    c.setRequestProperty("Authorization", "Bearer " + key);
                    c.setRequestProperty("Content-Type", "application/json");
                    c.setDoOutput(true);
                    OutputStream os = c.getOutputStream();
                    os.write(("{\"p_device\":\"" + device.replace("\"", "") + "\"}").getBytes(StandardCharsets.UTF_8));
                    os.close();

                    if (c.getResponseCode() != 200) return;
                    BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = r.readLine()) != null) sb.append(line);
                    r.close();

                    JSONArray rows = new JSONArray(sb.toString());
                    int total = 0;
                    String name = "";
                    String last = "";
                    for (int i = 0; i < rows.length(); i++) {
                        JSONObject row = rows.getJSONObject(i);
                        int unread = row.optInt("unread", 0);
                        total += unread;
                        if (unread > 0 && name.isEmpty()) {
                            name = row.optString("name", "");
                            last = row.optString("last_message", "");
                        }
                    }
                    if (firstRun) {
                        lastCount = total; // ما نزعقوش على القديم
                        firstRun = false;
                    } else if (total > lastCount) {
                        notifyNew(total, name, last);
                        lastCount = total;
                    } else {
                        lastCount = total;
                    }
                } catch (Exception e) {
                    /* بلا إنترنت ولا خطأ مؤقت */
                } finally {
                    if (c != null) c.disconnect();
                }
            }
        }).start();
    }
}
