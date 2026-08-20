package com.adminpanel.bridge.console;

import com.adminpanel.bridge.AdminPanelBridge;
import com.adminpanel.bridge.ws.WsHub;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.Appender;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.layout.PatternLayout;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.time.ZoneId;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Taps the server's root Log4j2 logger so the web console shows real server output
 * (not just what our own plugin logs), and keeps a ring buffer for new WS subscribers.
 */
public class ConsoleCapture extends AbstractAppender {

    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault());

    private final WsHub wsHub;
    private final Deque<String> buffer = new ArrayDeque<>();
    private final ReentrantLock lock = new ReentrantLock();
    private int bufferSize = 500;

    public ConsoleCapture(WsHub wsHub) {
        super("AdminPanelConsoleCapture", null, PatternLayout.createDefaultLayout(), false, null);
        this.wsHub = wsHub;
    }

    public void attach() {
        this.bufferSize = AdminPanelBridge.get().getConfig().getInt("console.buffer-size", 500);
        start();
        Logger rootLogger = (Logger) LogManager.getRootLogger();
        rootLogger.addAppender(this);
    }

    public void detach() {
        Logger rootLogger = (Logger) LogManager.getRootLogger();
        rootLogger.removeAppender(this);
        stop();
    }

    @Override
    public void append(LogEvent event) {
        String line = "[" + TIME_FMT.format(Instant.ofEpochMilli(event.getTimeMillis())) + " " + event.getLevel() + "] " + event.getMessage().getFormattedMessage();
        lock.lock();
        try {
            buffer.addLast(line);
            while (buffer.size() > bufferSize) buffer.removeFirst();
        } finally {
            lock.unlock();
        }
        wsHub.broadcastConsoleLine(line);
    }

    public List<String> snapshot() {
        lock.lock();
        try {
            return List.copyOf(buffer);
        } finally {
            lock.unlock();
        }
    }
}
