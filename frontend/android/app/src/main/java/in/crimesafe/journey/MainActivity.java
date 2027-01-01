package in.crimesafe.journey;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PublicAlertsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
