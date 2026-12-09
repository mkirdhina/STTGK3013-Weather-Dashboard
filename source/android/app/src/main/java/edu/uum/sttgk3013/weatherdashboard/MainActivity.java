package edu.uum.sttgk3013.weatherdashboard;

import android.os.Bundle;
import android.view.View;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Turn off the Android 12+ "stretch" effect when a page is scrolled past its end.
        // style.css also sets overscroll-behavior: none for the same reason.
        getBridge().getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
    }
}
