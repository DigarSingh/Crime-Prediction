package in.crimesafe.journey;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

public class PublicAlertService extends FirebaseMessagingService {
    private static final String CHANNEL = "crimesafe_public";

    static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "Public safety updates", NotificationManager.IMPORTANCE_DEFAULT));
        }
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        if (!"on".equals(PublicAlertsPlugin.state(this))
            || !("/topics/" + PublicAlertsPlugin.TOPIC).equals(message.getFrom())) return;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this,
                Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        RemoteMessage.Notification notification = message.getNotification();
        String body = notification == null ? message.getData().get("body") : notification.getBody();
        if (body == null || body.trim().isEmpty()) return;
        createChannel(this);
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        getSystemService(NotificationManager.class).notify(311, new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_safety_alert)
            .setContentTitle("CrimeSafe AI")
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build());
    }
}
