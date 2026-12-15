// SPDX-License-Identifier: GPL-3.0-only
import java.io.*;
import java.nio.file.*;
import java.util.*;

/**
 * IPC handler for PassMan.
 *
 * Protocol: newline-delimited JSON over stdin/stdout.
 * Each request is one line of JSON. Each response is one line of JSON.
 * stderr is used for debug/error logging (Python reads stdout only).
 *
 * Request format:  {"cmd": "<command>", "id": <int>, ...args}
 * Response format: {"id": <int>, "ok": true,  "data": ...}
 *                  {"id": <int>, "ok": false, "error": "<message>"}
 *
 * Supported commands:
 *   set_root     path
 *   get_root
 *   list_books
 *   read_book    name
 *   write_book   name, data (base64)
 *   delete_book  name
 *   nuke
 *   ping
 */
public class IPCHandler {

    private final BufferedReader in;
    private final PrintStream out;
    private final PrintStream log; // stderr

    public IPCHandler(InputStream stdin, PrintStream stdout, PrintStream stderr) {
        this.in  = new BufferedReader(new InputStreamReader(stdin, java.nio.charset.StandardCharsets.UTF_8));
        this.out = stdout;
        this.log = stderr;
    }

    // ─── Main Loop ────────────────────────────────────────────────────────────

    public void run() {
        log.println("[PassMan Java] IPC handler started");
        String line;
        try {
            while ((line = in.readLine()) != null) {
                line = line.trim();
                if (line.isEmpty()) continue;
                handleLine(line);
            }
        } catch (IOException e) {
            log.println("[PassMan Java] IPC read error: " + e.getMessage());
        }
        log.println("[PassMan Java] IPC handler shut down");
    }

    private void handleLine(String line) {
        String id = "0";
        String cmd = "";
        try {
            Map<String, String> req = Json.parse(line);
            id = req.getOrDefault("id", "0");
            cmd = req.getOrDefault("cmd", "");
            String response = dispatch(cmd, req, id);
            out.println(response);
            out.flush();
        } catch (IllegalArgumentException | SecurityException e) {
            // Client errors — bad input
            sendError(id, "Bad request: " + e.getMessage());
        } catch (FileNotFoundException e) {
            sendError(id, "Not found: " + e.getMessage());
        } catch (IllegalStateException e) {
            // Config/state errors
            sendError(id, "State error: " + e.getMessage());
        } catch (Exception e) {
            // Unexpected errors
            log.println("[PassMan Java] Unhandled error for cmd=" + cmd + ": " + e);
            sendError(id, "Internal error: " + e.getMessage());
        }
    }

    // ─── Dispatch ─────────────────────────────────────────────────────────────

    private String dispatch(String cmd, Map<String, String> req, String id)
            throws Exception {

        switch (cmd) {

            // ── Ping ──────────────────────────────────────────────────────────
            case "ping": {
                return ok(id, Json.quoted("pong"));
            }

            // ── Set books root directory ───────────────────────────────────────
            case "set_root": {
                String path = require(req, "path");
                Config.setBooksDir(path);
                return ok(id, "true");
            }

            // ── Get current books root directory ──────────────────────────────
            case "get_root": {
                String dir = Config.getBooksDir();
                return ok(id, dir == null ? "null" : Json.quoted(dir));
            }

            // ── List books ────────────────────────────────────────────────────
            case "list_books": {
                Path dir = requireDir();
                List<String> books = BookStore.listBooks(dir);
                return ok(id, Json.array(books));
            }

            // ── Read book (returns base64 blob) ───────────────────────────────
            case "read_book": {
                String name = require(req, "name");
                Path dir = requireDir();
                String data = BookStore.readBook(dir, name);
                return ok(id, Json.quoted(data));
            }

            // ── Write book (accepts base64 blob) ──────────────────────────────
            case "write_book": {
                String name = require(req, "name");
                String data = require(req, "data");
                Path dir = requireDir();
                BookStore.writeBook(dir, name, data);
                return ok(id, "true");
            }

            // ── Delete (wipe) a single book ───────────────────────────────────
            case "delete_book": {
                String name = require(req, "name");
                Path dir = requireDir();
                BookStore.deleteBook(dir, name);
                return ok(id, "true");
            }

            // ── Nuke: wipe all books ──────────────────────────────────────────
            case "nuke": {
                Path dir = requireDir();
                int count = SecureWipe.wipeAll(dir);
                return ok(id, String.valueOf(count));
            }

            // ── Get theme ────────────────────────────────────────────────────
            case "get_theme": {
                String theme = Config.getTheme();
                return ok(id, Json.quoted(theme));
            }

            // ── Set theme ────────────────────────────────────────────────────
            case "set_theme": {
                String theme = require(req, "theme");
                Config.setTheme(theme);
                return ok(id, "true");
            }

            default:
                throw new IllegalArgumentException("Unknown command: " + cmd);
        }
    }

    // ─── Response Builders ────────────────────────────────────────────────────

    private String ok(String id, String dataJson) {
        return Json.obj()
                .putRaw("id",  id)   // raw: emit as integer, not quoted string
                .put("ok", true)
                .putRaw("data", dataJson)
                .build();
    }

    private void sendError(String id, String message) {
        String resp = Json.obj()
                .putRaw("id",   id)  // raw: emit as integer, not quoted string
                .put("ok",    false)
                .put("error", message)
                .build();
        out.println(resp);
        out.flush();
        log.println("[PassMan Java] Error sent: " + message);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private static String require(Map<String, String> req, String key) {
        String val = req.get(key);
        if (val == null || val.isBlank() || val.equals("null"))
            throw new IllegalArgumentException("Missing required field: " + key);
        return val;
    }

    private static Path requireDir() {
        String dir = Config.getBooksDir();
        if (dir == null)
            throw new IllegalStateException("Books directory not configured. Call set_root first.");
        Path p = Paths.get(dir);
        if (!Files.exists(p) || !Files.isDirectory(p))
            throw new IllegalStateException("Books directory no longer exists: " + dir);
        return p;
    }
}
