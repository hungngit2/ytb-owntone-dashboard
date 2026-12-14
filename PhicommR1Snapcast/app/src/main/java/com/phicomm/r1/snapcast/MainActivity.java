package com.phicomm.r1.snapcast;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.FileOutputStream;
import java.util.Locale;

public class MainActivity extends Activity {

    private ConfigManager configManager;
    private TextView tvStatusBadge;
    private TextView tvStats;
    private EditText etServerHost;
    private EditText etHostId;
    private EditText etAlsaDevice;
    private RadioGroup rgChannel;
    private CheckBox cbAutoBoot;
    private Button btnToggleService;
    private TextView tvLogs;
    private ScrollView svLogs;

    private boolean isRunning = false;

    private final BroadcastReceiver statusReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            updateUiFromIntent(intent);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        configManager = new ConfigManager(this);

        tvStatusBadge = findViewById(R.id.tvStatusBadge);
        tvStats = findViewById(R.id.tvStats);
        etServerHost = findViewById(R.id.etServerHost);
        etHostId = findViewById(R.id.etHostId);
        etAlsaDevice = findViewById(R.id.etAlsaDevice);
        rgChannel = findViewById(R.id.rgChannel);
        cbAutoBoot = findViewById(R.id.cbAutoBoot);
        Button btnSaveApply = findViewById(R.id.btnSaveApply);
        btnToggleService = findViewById(R.id.btnToggleService);
        Button btnClearLog = findViewById(R.id.btnClearLog);
        tvLogs = findViewById(R.id.tvLogs);
        svLogs = findViewById(R.id.svLogs);

        loadConfigIntoUi();

        btnSaveApply.setOnClickListener(v -> {
            saveConfigFromUi();
            Intent svc = new Intent(this, SnapcastService.class);
            svc.setAction(SnapcastService.ACTION_RESTART);
            startService(svc);
            Toast.makeText(this, "Saved & restarting snapclient...", Toast.LENGTH_SHORT).show();
        });

        btnToggleService.setOnClickListener(v -> {
            saveConfigFromUi();
            Intent svc = new Intent(this, SnapcastService.class);
            svc.setAction(isRunning ? SnapcastService.ACTION_STOP : SnapcastService.ACTION_START);
            startService(svc);
        });

        btnClearLog.setOnClickListener(v -> {
            try (FileOutputStream fos = new FileOutputStream(configManager.getLogFile(), false)) {
                fos.write(new byte[0]);
            } catch (Exception ignored) {
            }
            tvLogs.setText("");
        });

        Intent initIntent = new Intent(this, SnapcastService.class);
        initIntent.setAction(SnapcastService.ACTION_START);
        startService(initIntent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        registerReceiver(statusReceiver, new IntentFilter(SnapcastService.ACTION_STATUS_BROADCAST));
    }

    @Override
    protected void onPause() {
        super.onPause();
        unregisterReceiver(statusReceiver);
    }

    private void loadConfigIntoUi() {
        etServerHost.setText(configManager.getServerHost());
        etHostId.setText(configManager.getHostId());
        etAlsaDevice.setText(configManager.getAlsaDevice());
        String mode = configManager.getChannelMode();
        if ("left".equals(mode)) {
            rgChannel.check(R.id.rbLeft);
        } else if ("right".equals(mode)) {
            rgChannel.check(R.id.rbRight);
        } else {
            rgChannel.check(R.id.rbStereo);
        }
        cbAutoBoot.setChecked(configManager.isAutoBootEnabled());
    }

    private void saveConfigFromUi() {
        configManager.setServerHost(etServerHost.getText().toString());
        configManager.setHostId(etHostId.getText().toString());
        configManager.setAlsaDevice(etAlsaDevice.getText().toString());
        int checked = rgChannel.getCheckedRadioButtonId();
        if (checked == R.id.rbLeft) {
            configManager.setChannelMode("left");
        } else if (checked == R.id.rbRight) {
            configManager.setChannelMode("right");
        } else {
            configManager.setChannelMode("stereo");
        }
        configManager.setAutoBootEnabled(cbAutoBoot.isChecked());
    }

    private void updateUiFromIntent(Intent intent) {
        isRunning = intent.getBooleanExtra(SnapcastService.EXTRA_RUNNING, false);
        int pid = intent.getIntExtra(SnapcastService.EXTRA_PID, -1);
        long rss = intent.getLongExtra(SnapcastService.EXTRA_RSS_KB, 0L);
        String logs = intent.getStringExtra(SnapcastService.EXTRA_LOGS);

        if (isRunning) {
            tvStatusBadge.setText(R.string.status_running);
            tvStatusBadge.setBackgroundColor(getResources().getColor(R.color.status_green));
            btnToggleService.setText(R.string.btn_stop);
            btnToggleService.setBackgroundColor(getResources().getColor(R.color.status_red));
        } else {
            tvStatusBadge.setText(R.string.status_stopped);
            tvStatusBadge.setBackgroundColor(getResources().getColor(R.color.status_red));
            btnToggleService.setText(R.string.btn_start);
            btnToggleService.setBackgroundColor(getResources().getColor(R.color.status_green));
        }

        tvStats.setText(String.format(
                Locale.US,
                "snapclient: %s (%.1f MB) -> %s:1704",
                pid > 0 ? String.valueOf(pid) : "--",
                rss / 1024.0,
                configManager.getServerHost()
        ));

        if (logs != null) {
            tvLogs.setText(logs);
            svLogs.post(() -> svLogs.fullScroll(View.FOCUS_DOWN));
        }
    }
}
