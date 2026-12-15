// SPDX-License-Identifier: GPL-3.0-only
import java.util.*;

/**
 * Minimal JSON builder and parser for PassMan IPC messages.
 * Handles flat objects with String, Boolean, and null values.
 * No external dependencies required.
 */
public class Json {

    // ─── Builder ──────────────────────────────────────────────────────────────

    public static class Obj {
        private final List<String> parts = new ArrayList<>();

        public Obj put(String key, String value) {
            parts.add(quoted(key) + ":" + (value == null ? "null" : quoted(value)));
            return this;
        }

        public Obj put(String key, int value) {
            parts.add(quoted(key) + ":" + value);
            return this;
        }

        public Obj put(String key, boolean value) {
            parts.add(quoted(key) + ":" + value);
            return this;
        }

        public Obj putRaw(String key, String rawJson) {
            parts.add(quoted(key) + ":" + rawJson);
            return this;
        }

        public Obj putNull(String key) {
            parts.add(quoted(key) + ":null");
            return this;
        }

        public String build() {
            return "{" + String.join(",", parts) + "}";
        }

        @Override
        public String toString() {
            return build();
        }
    }

    public static Obj obj() {
        return new Obj();
    }

    /** Build a JSON array from a list of strings. */
    public static String array(List<String> items) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < items.size(); i++) {
            if (i > 0) sb.append(",");
            sb.append(quoted(items.get(i)));
        }
        sb.append("]");
        return sb.toString();
    }

    /** Escape and quote a string for JSON output. */
    public static String quoted(String s) {
        if (s == null) return "null";
        StringBuilder out = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\', '"' -> out.append('\\').append(c);
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
                }
            }
        }
        return out.append('"').toString();
    }

    // ─── Parser ───────────────────────────────────────────────────────────────

    /**
     * Parse a flat JSON object into a Map<String, String>.
     * Values are returned as raw strings (unquoted if they were strings).
     * Handles: strings, numbers, booleans, null.
     * Does NOT handle nested objects or arrays as values.
     */
    public static Map<String, String> parse(String json) {
        Map<String, String> result = new LinkedHashMap<>();
        if (json == null) return result;

        json = json.trim();
        if (!json.startsWith("{") || !json.endsWith("}")) return result;
        json = json.substring(1, json.length() - 1).trim();

        int i = 0;
        while (i < json.length()) {
            // skip whitespace and commas
            while (i < json.length() && (json.charAt(i) == ',' || Character.isWhitespace(json.charAt(i))))
                i++;
            if (i >= json.length()) break;

            // read key
            if (json.charAt(i) != '"') break;
            int[] keyEnd = readString(json, i);
            String key = json.substring(i + 1, keyEnd[0]);
            i = keyEnd[1];

            // skip colon
            while (i < json.length() && (json.charAt(i) == ':' || Character.isWhitespace(json.charAt(i))))
                i++;

            // read value
            if (i >= json.length()) break;
            char c = json.charAt(i);
            String value;
            if (c == '"') {
                int[] valEnd = readString(json, i);
                value = json.substring(i + 1, valEnd[0]);
                i = valEnd[1];
            } else {
                // number, boolean, null
                int end = i;
                while (end < json.length() && json.charAt(end) != ',' && json.charAt(end) != '}')
                    end++;
                value = json.substring(i, end).trim();
                i = end;
            }

            result.put(unescape(key), unescape(value));
        }
        return result;
    }

    /** Read a JSON string starting at index `start` (which must be a '"'). */
    private static int[] readString(String json, int start) {
        int i = start + 1;
        while (i < json.length()) {
            char c = json.charAt(i);
            if (c == '\\') {
                i += 2; // skip escaped char
            } else if (c == '"') {
                return new int[]{i, i + 1};
            } else {
                i++;
            }
        }
        return new int[]{i, i};
    }

    private static String unescape(String s) {
        // Decode once so a literal backslash in a Windows path stays literal.
        if (s.indexOf('\\') == -1) return s;
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c != '\\') {
                out.append(c);
                continue;
            }
            if (++i >= s.length()) throw new IllegalArgumentException("Incomplete escape");
            switch (s.charAt(i)) {
                case '\\', '"', '/' -> out.append(s.charAt(i));
                case 'n' -> out.append('\n');
                case 'r' -> out.append('\r');
                case 't' -> out.append('\t');
                case 'b' -> out.append('\b');
                case 'f' -> out.append('\f');
                case 'u' -> {
                    if (i + 4 >= s.length()) throw new IllegalArgumentException("Incomplete Unicode escape");
                    out.append((char) Integer.parseInt(s, i + 1, i + 5, 16));
                    i += 4;
                }
                default -> throw new IllegalArgumentException("Invalid escape");
            }
        }
        return out.toString();
    }
}
