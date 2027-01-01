package in.crimesafe.journey;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name = "PublicAlerts")
public class PublicAlertsPlugin extends Plugin {
    static final String TOPIC = "crimesafe_public_alerts";
    private static final String STATE = "state";

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("public_alerts", Context.MODE_PRIVATE);
    }

    static String state(Context context) {
        return preferences(context).getString(STATE, "off");
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("configured", !FirebaseApp.getApps(getContext()).isEmpty());
        result.put("state", state(getContext()));
        result.put("allowed", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(result);
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        Boolean enable = call.getBoolean("enabled");
        Context context = getContext();
        if (enable == null || FirebaseApp.getApps(context).isEmpty()) {
            call.reject("Firebase is unavailable in this build.");
            return;
        }
        if (enable && !NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            call.reject("Allow notifications in Android settings first.");
            return;
        }
        if (!enable && "off".equals(state(context))) {
            status(call);
            return;
        }

        // A pending change survives app restarts. Only report success after FCM
        // confirms the operation. Never expose registration tokens to JavaScript.
        String pending = enable ? "enabling" : "disabling";
        preferences(context).edit().putString(STATE, pending).apply();
        FirebaseMessaging messaging = FirebaseMessaging.getInstance();
        messaging.setAutoInitEnabled(enable);
        if (enable) PublicAlertService.createChannel(context);
        (enable ? messaging.subscribeToTopic(TOPIC) : messaging.unsubscribeFromTopic(TOPIC))
            .addOnCompleteListener(task -> {
                if (task.isSuccessful() && pending.equals(state(context))) {
                    preferences(context).edit().putString(STATE, enable ? "on" : "off").apply();
                }
                if (task.isSuccessful()) status(call);
                else call.reject("Firebase could not confirm the change. Please retry.");
            });
    }
}
