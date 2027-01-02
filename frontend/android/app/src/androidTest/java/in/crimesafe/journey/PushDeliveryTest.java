package in.crimesafe.journey;

import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;
import static org.junit.Assume.assumeTrue;

import android.app.NotificationManager;
import android.content.Context;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationManagerCompat;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.messaging.FirebaseMessaging;
import java.util.concurrent.TimeUnit;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Run each phase separately so Android can receive the message after the app exits. */
@RunWith(AndroidJUnit4.class)
public class PushDeliveryTest {
    private Context context;
    private String topic;

    @Before
    public void requireTestTopic() {
        topic = InstrumentationRegistry.getArguments().getString("testTopic", "");
        assumeTrue(topic.matches("crimesafe_test_[a-f0-9]{32}"));
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
    }

    @Test
    public void subscribe() throws Exception {
        assertTrue("Allow notifications on this test phone", NotificationManagerCompat.from(context).areNotificationsEnabled());
        PublicAlertService.createChannel(context);
        Tasks.await(FirebaseMessaging.getInstance().subscribeToTopic(topic), 45, TimeUnit.SECONDS);
    }

    @Test
    public void verifyDelivery() {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        long until = SystemClock.elapsedRealtime() + 45000;
        do {
            for (StatusBarNotification entry : manager.getActiveNotifications()) {
                if (topic.equals(entry.getTag())) {
                    manager.cancel(entry.getTag(), entry.getId());
                    return;
                }
            }
            SystemClock.sleep(500);
        } while (SystemClock.elapsedRealtime() < until);
        fail("The test notification was not present in CrimeSafe's notification tray.");
    }

    @Test
    public void unsubscribe() throws Exception {
        Tasks.await(FirebaseMessaging.getInstance().unsubscribeFromTopic(topic), 45, TimeUnit.SECONDS);
    }
}
