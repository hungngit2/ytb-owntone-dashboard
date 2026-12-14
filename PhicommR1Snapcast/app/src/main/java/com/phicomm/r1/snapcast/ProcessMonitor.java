package com.phicomm.r1.snapcast;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

public final class ProcessMonitor {

    public static final class ProcessInfo {
        public final int pid;
        public final long rssKb;

        public ProcessInfo(int pid, long rssKb) {
            this.pid = pid;
            this.rssKb = rssKb;
        }
    }

    private ProcessMonitor() {
    }

    public static ProcessInfo findProcessByBinary(String binaryName) {
        File procDir = new File("/proc");
        File[] entries = procDir.listFiles();
        if (entries == null) {
            return null;
        }
        for (File entry : entries) {
            String name = entry.getName();
            if (!isNumeric(name)) {
                continue;
            }
            String cmdline = readSmallFile(new File(entry, "cmdline"));
            if (cmdline != null && cmdline.contains(binaryName)) {
                int pid = Integer.parseInt(name);
                long rssKb = readVmRssKb(new File(entry, "status"));
                return new ProcessInfo(pid, rssKb);
            }
        }
        return null;
    }

    private static boolean isNumeric(String s) {
        if (s == null || s.isEmpty()) return false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c < '0' || c > '9') return false;
        }
        return true;
    }

    private static String readSmallFile(File file) {
        if (!file.canRead()) return null;
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[512];
            int n = fis.read(buf);
            if (n <= 0) return "";
            for (int i = 0; i < n; i++) {
                if (buf[i] == 0) buf[i] = ' ';
            }
            return new String(buf, 0, n, StandardCharsets.UTF_8).trim();
        } catch (Exception e) {
            return null;
        }
    }

    private static long readVmRssKb(File statusFile) {
        if (!statusFile.canRead()) return 0L;
        try (BufferedReader br = new BufferedReader(
                new InputStreamReader(new FileInputStream(statusFile), StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                if (line.startsWith("VmRSS:")) {
                    String[] parts = line.substring(6).trim().split("\\s+");
                    if (parts.length >= 1) {
                        return Long.parseLong(parts[0]);
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return 0L;
    }
}
