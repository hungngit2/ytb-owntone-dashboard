package com.phicomm.r1.snapcast;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class SnapcastService extends Service {
    private static final String TAG = "PhicommR1Snapcast";

    public static final String ACTION_START = "com.phicomm.r1.snapcast.ACTION_START";
    public static final String ACTION_STOP = "com.phicomm.r1.snapcast.ACTION_STOP";
    public static final String ACTION_RESTART = "com.phicomm.r1.snapcast.ACTION_RESTART";
    public static final String ACTION_STATUS_BROADCAST = "com.phicomm.r1.snapcast.STATUS_UPDATE";

    public static final String EXTRA_RUNNING = "running";
    public static final String EXTRA_PID = "pid";
    public static final String EXTRA_RSS_KB = "rss_kb";
    public static final String EXTRA_LOGS = "logs";

    private static final String BIN_SNAPCLIENT = "libsnapclient.so";
    private static final long MAX_LOG_BYTES = 64 * 1024;

    private ConfigManager configManager;
    private ScheduledExecutorService executor;
    private PowerManager.WakeLock wakeLock;
    private Process snapProcess;
    private volatile boolean shouldRun = false;

    @Override
    public void onCreate() {
        super.onCreate();
        configManager = new ConfigManager(this);
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PhicommR1Snapcast::WakeLock");
        }
        executor = Executors.newSingleThreadScheduledExecutor();
        executor.scheduleWithFixedDelay(this::watchdogTick, 2, 10, TimeUnit.SECONDS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;
        if (ACTION_STOP.equals(action)) {
            shouldRun = false;
            executor.execute(() -> {
                stopClient();
                releaseWakeLock();
                broadcastStatus();
                stopSelf();
            });
            return START_NOT_STICKY;
        }

        if (ACTION_RESTART.equals(action)) {
            shouldRun = true;
            executor.execute(() -> {
                acquireWakeLock();
                stopClient();
                startClient();
                broadcastStatus();
            });
            return START_STICKY;
        }

        shouldRun = true;
        executor.execute(() -> {
            acquireWakeLock();
            if (!isProcessAlive(snapProcess) && ProcessMonitor.findProcessByBinary(BIN_SNAPCLIENT) == null) {
                startClient();
            }
            broadcastStatus();
        });
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        shouldRun = false;
        stopClient();
        if (executor != null) {
            executor.shutdownNow();
        }
        releaseWakeLock();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void acquireWakeLock() {
        if (wakeLock != null && !wakeLock.isHeld()) {
            wakeLock.acquire();
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
    }

    private void watchdogTick() {
        try {
            if (shouldRun) {
                boolean alive = isProcessAlive(snapProcess)
                        || ProcessMonitor.findProcessByBinary(BIN_SNAPCLIENT) != null;
                if (!alive) {
                    appendLog("Watchdog: snapclient not running, restarting...");
                    startClient();
                }
            }
            truncateLogIfNeeded();
            broadcastStatus();
        } catch (Throwable t) {
            Log.e(TAG, "Watchdog error", t);
        }
    }

    private void startClient() {
        try {
            configManager.writeAlsaConfig();
        } catch (Exception e) {
            appendLog("ERROR writing ALSA config: " + e.getMessage());
            return;
        }

        File bin = new File(getApplicationInfo().nativeLibraryDir, BIN_SNAPCLIENT);
        if (!bin.exists()) {
            appendLog("ERROR: Missing " + bin.getAbsolutePath());
            return;
        }

        try {
            ProcessBuilder pb = new ProcessBuilder(
                    bin.getAbsolutePath(),
                    "-h", configManager.getServerHost(),
                    "-p", "1704",
                    "--player", "opensl",
                    "--hostID", configManager.getHostId());
            pb.redirectErrorStream(true);
            snapProcess = pb.start();
            drainProcessOutput(snapProcess);
            appendLog("Started snapclient -> " + configManager.getServerHost()
                    + ":1704 (opensl, id=" + configManager.getHostId() + ")");
        } catch (Throwable t) {
            appendLog("ERROR starting snapclient: " + t.getMessage());
        }
    }

    private void stopClient() {
        if (snapProcess != null) {
            snapProcess.destroy();
            snapProcess = null;
        }
    }

    private void drainProcessOutput(Process proc) {
        Thread t = new Thread(() -> {
            try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(proc.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) {
                    appendLog("[snapclient] " + line);
                }
            } catch (Exception ignored) {
            }
        }, "log-snapclient");
        t.setDaemon(true);
        t.start();
    }

    private static boolean isProcessAlive(Process p) {
        if (p == null) return false;
        try {
            p.exitValue();
            return false;
        } catch (IllegalThreadStateException e) {
            return true;
        }
    }

    private void broadcastStatus() {
        ProcessMonitor.ProcessInfo info = ProcessMonitor.findProcessByBinary(BIN_SNAPCLIENT);
        Intent intent = new Intent(ACTION_STATUS_BROADCAST);
        intent.setPackage(getPackageName());
        intent.putExtra(EXTRA_RUNNING, info != null);
        intent.putExtra(EXTRA_PID, info != null ? info.pid : -1);
        intent.putExtra(EXTRA_RSS_KB, info != null ? info.rssKb : 0L);
        intent.putExtra(EXTRA_LOGS, readTailLogs(8192));
        sendBroadcast(intent);
    }

    private void appendLog(String msg) {
        String ts = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        String line = "[" + ts + "] " + msg + "\n";
        Log.i(TAG, msg);
        try {
            File logFile = configManager.getLogFile();
            try (RandomAccessFile raf = new RandomAccessFile(logFile, "rw")) {
                raf.seek(raf.length());
                raf.write(line.getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
        }
    }

    private void truncateLogIfNeeded() {
        File logFile = configManager.getLogFile();
        if (logFile.exists() && logFile.length() > MAX_LOG_BYTES) {
            String tail = readTailLogs(16384);
            try (RandomAccessFile raf = new RandomAccessFile(logFile, "rw")) {
                raf.setLength(0);
                raf.write(tail.getBytes(StandardCharsets.UTF_8));
            } catch (Exception ignored) {
            }
        }
    }

    private String readTailLogs(int maxBytes) {
        File logFile = configManager.getLogFile();
        if (!logFile.exists()) {
            return "";
        }
        try (RandomAccessFile raf = new RandomAccessFile(logFile, "r")) {
            long len = raf.length();
            long start = Math.max(0, len - maxBytes);
            raf.seek(start);
            byte[] buf = new byte[(int) (len - start)];
            raf.readFully(buf);
            return new String(buf, StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "";
        }
    }
}
