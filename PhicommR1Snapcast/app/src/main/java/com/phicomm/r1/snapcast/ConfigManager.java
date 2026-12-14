package com.phicomm.r1.snapcast;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.text.TextUtils;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

public final class ConfigManager {
    private static final String PREFS_NAME = "phicomm_r1_snapcast_prefs";
    private static final String KEY_SERVER_HOST = "server_host";
    private static final String KEY_HOST_ID = "host_id";
    private static final String KEY_ALSA_DEVICE = "alsa_device";
    private static final String KEY_CHANNEL_MODE = "channel_mode";
    private static final String KEY_AUTO_BOOT = "auto_start_boot";

    private final Context context;
    private final SharedPreferences prefs;

    public ConfigManager(Context context) {
        this.context = context.getApplicationContext();
        this.prefs = this.context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public String getServerHost() {
        String host = prefs.getString(KEY_SERVER_HOST, "10.0.1.100");
        return TextUtils.isEmpty(host) ? "10.0.1.100" : host.trim();
    }

    public void setServerHost(String host) {
        String clean = host == null ? "10.0.1.100" : host.trim();
        prefs.edit().putString(KEY_SERVER_HOST, TextUtils.isEmpty(clean) ? "10.0.1.100" : clean).apply();
    }

    public String getHostId() {
        String saved = prefs.getString(KEY_HOST_ID, "");
        if (!TextUtils.isEmpty(saved)) {
            return saved;
        }
        String host = readSystemProp("net.hostname");
        if (!TextUtils.isEmpty(host)) {
            return host.replace('_', ' ');
        }
        String model = Build.MODEL != null ? Build.MODEL.trim() : "";
        return TextUtils.isEmpty(model) ? "Phicomm R1" : model;
    }

    public void setHostId(String id) {
        prefs.edit().putString(KEY_HOST_ID, id == null ? "" : id.trim()).apply();
    }

    public String getAlsaDevice() {
        String dev = prefs.getString(KEY_ALSA_DEVICE, "hw:2,0");
        return TextUtils.isEmpty(dev) ? "hw:2,0" : dev.trim();
    }

    public void setAlsaDevice(String device) {
        String clean = device == null ? "hw:2,0" : device.trim();
        prefs.edit().putString(KEY_ALSA_DEVICE, TextUtils.isEmpty(clean) ? "hw:2,0" : clean).apply();
    }

    /** "stereo", "left", or "right" */
    public String getChannelMode() {
        String mode = prefs.getString(KEY_CHANNEL_MODE, "stereo");
        if ("left".equals(mode) || "right".equals(mode)) {
            return mode;
        }
        return "stereo";
    }

    public void setChannelMode(String mode) {
        if (!"left".equals(mode) && !"right".equals(mode)) {
            mode = "stereo";
        }
        prefs.edit().putString(KEY_CHANNEL_MODE, mode).apply();
    }

    public boolean isAutoBootEnabled() {
        return prefs.getBoolean(KEY_AUTO_BOOT, true);
    }

    public void setAutoBootEnabled(boolean enabled) {
        prefs.edit().putBoolean(KEY_AUTO_BOOT, enabled).apply();
    }

    public File getAlsaConfigFile() {
        File alsaDir = new File(context.getFilesDir(), "alsa");
        if (!alsaDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            alsaDir.mkdirs();
        }
        return new File(alsaDir, "alsa.conf");
    }

    public File getLogFile() {
        return new File(context.getFilesDir(), "snapclient.log");
    }

    public void writeAlsaConfig() throws IOException {
        String mode = getChannelMode();
        String ttable;
        if ("left".equals(mode)) {
            ttable = "        0.0 1\n        0.1 1\n";
        } else if ("right".equals(mode)) {
            ttable = "        1.0 1\n        1.1 1\n";
        } else {
            ttable = "        0.0 1\n        1.1 1\n";
        }
        String dev = getAlsaDevice();
        String alsaConf = ""
                + "pcm.!default {\n"
                + "    type plug\n"
                + "    slave.pcm \"r1_channel\"\n"
                + "}\n"
                + "pcm.r1_channel {\n"
                + "    type route\n"
                + "    slave.pcm \"" + dev + "\"\n"
                + "    ttable {\n"
                + ttable
                + "    }\n"
                + "}\n"
                + "ctl.!default {\n"
                + "    type hw\n"
                + "    card 2\n"
                + "}\n"
                + "pcm.hw {\n"
                + "    @args [ CARD DEV SUBDEV ]\n"
                + "    @args.CARD { type string default 2 }\n"
                + "    @args.DEV { type integer default 0 }\n"
                + "    @args.SUBDEV { type integer default -1 }\n"
                + "    type hw\n"
                + "    card $CARD\n"
                + "    device $DEV\n"
                + "    subdevice $SUBDEV\n"
                + "}\n";

        try (FileOutputStream fos = new FileOutputStream(getAlsaConfigFile(), false)) {
            fos.write(alsaConf.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String readSystemProp(String key) {
        try {
            Process p = new ProcessBuilder("getprop", key).start();
            try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
                String line = br.readLine();
                return line != null ? line.trim() : "";
            }
        } catch (Exception e) {
            return "";
        }
    }
}
