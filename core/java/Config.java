// SPDX-License-Identifier: GPL-3.0-only
import java.io.*;
import java.nio.file.*;
import java.util.Map;
import java.util.LinkedHashMap;

/**
 * Manages PassMan's configuration file (passman_config.json).
 * Stores key-value pairs: books_dir, theme, etc.
 *
 * The config file is always stored alongside BookManager.jar (or the
 * .class files), NOT relative to the current working directory.
 */
public class Config {

    private static final String CONFIG_FILE = "passman_config.json";

    /**
     * Resolve the absolute path to passman_config.json.
     */
    private static Path configPath() {
        try {
            Path classLocation = Paths.get(
                Config.class.getProtectionDomain().getCodeSource().getLocation().toURI()
            );
            Path base = Files.isDirectory(classLocation)
                    ? classLocation
                    : classLocation.getParent();
            return base.resolve(CONFIG_FILE);
        } catch (Exception e) {
            System.err.println("[PassMan Java] WARNING: Could not determine jar location, using cwd for config: " + e.getMessage());
            return Paths.get(CONFIG_FILE);
        }
    }

    // ─── Generic config access ────────────────────────────────────────────────

    /**
     * Read a single config value by key. Returns null if not found.
     */
    public static String get(String key) {
        Path cfg = configPath();
        if (!Files.exists(cfg)) return null;
        try {
            String content = Files.readString(cfg).trim();
            Map<String, String> map = Json.parse(content);
            String val = map.get(key);
            if (val == null || val.equals("null") || val.isBlank()) return null;
            return val;
        } catch (IOException e) {
            return null;
        }
    }

    /**
     * Write a single config value. Preserves all other existing keys.
     */
    public static void set(String key, String value) throws IOException {
        // Read existing config
        Map<String, String> map = new LinkedHashMap<>();
        Path cfg = configPath();
        if (Files.exists(cfg)) {
            try {
                String content = Files.readString(cfg).trim();
                map = new LinkedHashMap<>(Json.parse(content));
            } catch (IOException ignored) {}
        }
        // Update the key
        map.put(key, value);
        // Write back
        Json.Obj obj = Json.obj();
        for (Map.Entry<String, String> e : map.entrySet()) {
            obj.put(e.getKey(), e.getValue());
        }
        Files.writeString(cfg, obj.build());
    }

    // ─── Books directory (convenience wrappers) ───────────────────────────────

    public static String getBooksDir() {
        return get("books_dir");
    }

    public static void setBooksDir(String path) throws IOException {
        if (path == null || path.isBlank())
            throw new IllegalArgumentException("Books directory path must not be empty");

        Path dir = Paths.get(path).toAbsolutePath().normalize();

        if (!Files.exists(dir))
            throw new IllegalArgumentException("Path does not exist: " + dir);
        if (!Files.isDirectory(dir))
            throw new IllegalArgumentException("Path is not a directory: " + dir);

        set("books_dir", dir.toString());

        // Write root marker
        Path marker = dir.resolve(".passman_root");
        Files.writeString(marker, "ok");
    }

    // ─── Theme ────────────────────────────────────────────────────────────────

    public static String getTheme() {
        String theme = get("theme");
        return theme != null ? theme : "dark";  // default
    }

    public static void setTheme(String theme) throws IOException {
        if (theme == null || theme.isBlank())
            throw new IllegalArgumentException("Theme must not be empty");
        if (!theme.equals("dark") && !theme.equals("light"))
            throw new IllegalArgumentException("Unknown theme: " + theme);
        set("theme", theme);
    }

    // ─── Validation ───────────────────────────────────────────────────────────

    public static boolean isBooksDirectoryValid() {
        String dir = getBooksDir();
        if (dir == null) return false;
        Path p = Paths.get(dir);
        return Files.exists(p) && Files.isDirectory(p);
    }
}
