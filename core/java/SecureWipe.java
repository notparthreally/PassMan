// SPDX-License-Identifier: GPL-3.0-only
import java.io.*;
import java.nio.file.*;
import java.security.SecureRandom;

/**
 * Provides best-effort secure file deletion for PassMan.
 *
 * NOTE: On SSDs and copy-on-write filesystems (APFS, Btrfs, ZFS),
 * overwrite-based wiping cannot guarantee physical data destruction.
 * This implementation is appropriate for most HDD use cases and for
 * making casual recovery significantly harder on all systems.
 *
 * Three-pass wipe: random → zeros → random, then delete.
 */
public class SecureWipe {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int BUFFER_SIZE = 8192;

    /**
     * Wipe a single file.
     * Silently returns if the file does not exist.
     * Throws IOException if wiping or deletion fails.
     */
    public static void wipe(Path path) throws IOException {
        if (!Files.exists(path)) return;
        if (Files.isDirectory(path)) throw new IllegalArgumentException("wipe() targets files only, not directories");

        long size = Files.size(path);
        if (size == 0) {
            Files.delete(path);
            return;
        }

        // Pass 1: random bytes
        overwrite(path, size, true);
        // Pass 2: zeros
        overwrite(path, size, false);
        // Pass 3: random bytes
        overwrite(path, size, true);

        Files.delete(path);
    }

    /**
     * Wipe all recognised book files and the .passman_root marker in a directory.
     * Does not recurse into subdirectories.
     * Returns the count of files wiped.
     */
    public static int wipeAll(Path dir) throws IOException {
        if (!Files.exists(dir) || !Files.isDirectory(dir))
            throw new IllegalArgumentException("Not a valid directory: " + dir);

        int count = 0;
        try (DirectoryStream<Path> stream = Files.newDirectoryStream(dir)) {
            for (Path entry : stream) {
                if (Files.isRegularFile(entry)) {
                    String name = entry.getFileName().toString();
                    if (name.endsWith(".passmanbook") || name.endsWith(".passmandeaddrop") || name.equals(".passman_root")) {
                        wipe(entry);
                        count++;
                    }
                }
            }
        }
        return count;
    }

    /**
     * Wipe a single book by name within the configured books directory.
     */
    public static void wipeBook(Path dir, String name) throws IOException {
        validateBookName(name);
        Path target = dir.resolve(name).normalize();

        // Prevent path traversal
        if (!target.startsWith(dir))
            throw new SecurityException("Path traversal attempt blocked: " + name);

        wipe(target);
    }

    // ─── Internal ─────────────────────────────────────────────────────────────

    private static void overwrite(Path path, long size, boolean random) throws IOException {
        byte[] buffer = new byte[BUFFER_SIZE];
        long remaining = size;

        try (FileOutputStream fos = new FileOutputStream(path.toFile())) {
            while (remaining > 0) {
                int chunk = (int) Math.min(BUFFER_SIZE, remaining);
                if (random) {
                    RANDOM.nextBytes(buffer);
                } else {
                    java.util.Arrays.fill(buffer, (byte) 0x00);
                }
                fos.write(buffer, 0, chunk);
                remaining -= chunk;
            }
            fos.flush();
            fos.getFD().sync(); // fsync equivalent
        }
    }

    static void validateBookName(String name) {
        if (name == null || name.isBlank())
            throw new IllegalArgumentException("Book name must not be empty");
        if (name.contains("/") || name.contains("\\") || name.contains(".."))
            throw new SecurityException("Book name contains illegal path characters: " + name);
        if (name.length() > 128)
            throw new IllegalArgumentException("Book name too long (max 128 chars)");
    }
}
