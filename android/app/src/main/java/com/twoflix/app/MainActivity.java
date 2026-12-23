package com.twoflix.app;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.Arrays;
import java.util.List;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (getBridge() == null || getBridge().getWebView() == null) {
            return;
        }

        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        // Allow remote WebRTC video/audio streams to start without extra tap on Android WebView
        settings.setMediaPlaybackRequiresUserGesture(false);

        // Preserve Capacitor's BridgeWebChromeClient while granting WebRTC camera/mic requests
        webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
            private void delegatePermissionRequest(PermissionRequest request) {
                super.onPermissionRequest(request);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    List<String> resources = Arrays.asList(request.getResources());
                    boolean wantsVideo = resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                    boolean wantsAudio = resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);

                    if ((wantsVideo || wantsAudio) && !getBridge().isTrustedOrigin(request.getOrigin())) {
                        request.deny();
                        return;
                    }

                    boolean cameraGranted = !wantsVideo ||
                        ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                            == PackageManager.PERMISSION_GRANTED;
                    boolean micGranted = !wantsAudio ||
                        ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                            == PackageManager.PERMISSION_GRANTED;

                    if (cameraGranted && micGranted) {
                        request.grant(request.getResources());
                    } else {
                        // Requests missing Android runtime permissions via Capacitor's launcher, then grants/denies
                        delegatePermissionRequest(request);
                    }
                });
            }
        });
    }
}
