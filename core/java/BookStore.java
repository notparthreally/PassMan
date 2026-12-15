// SPDX-License-Identifier: GPL-3.0-only
import java.io.*;
import java.nio.file.*;
import java.util.*;

/**
 * Handles all file I/O for PassMan vault books.
 *
 * Books are stored as raw binary blobs (encrypted by the Python crypto layer).
 * Java treats them as opaque byte arrays — it never sees plaintext.
 * All data is transferred to/from Python as Base64.
 */
public class BookStore {

    // ─── List ─────────────────────────────────────────────────────────────────

    /**
     * List all recognised book files in the given directory.
     * Returns filenames only (not full paths), sorted alphabetically.
     */
    public static List<String> listBooks(Path dir) throws IOException {
        requireValidDir(dir);

        List<String> names = new ArrayList<>();
        try (DirectoryStream<Path> stream = Files.newDirectoryStream(dir)) {
            for (Path entry : stream) {
                if (Files.isRegularFile(entry)) {
                    String name = entry.getFileName().toString();
                    if (name.endsWith(".passmanbook") || name.endsWith(".passmandeaddrop")) {
                        names.add(name);
                    }
                }
            }
        }
        names.sort(String.CASE_INSENSITIVE_ORDER);
        return names;
    }

    // ─── Read ─────────────────────────────────────────────────────────────────

    /**
     * Read a book file and return its contents as a Base64-encoded string.
     * Python will Base64-decode this back to bytes before decrypting.
     */
    public static String readBook(Path dir, String name) throws IOException {
        SecureWipe.validateBookName(name);
        Path target = resolvedPath(dir, name);

        if (!Files.exists(target))
            throw new FileNotFoundException("Book not found: " + name);

        byte[] data = Files.readAllBytes(target);
        return Base64.getEncoder().encodeToString(data);
    }

    // ─── Write ────────────────────────────────────────────────────────────────

    /**
     * Write a book file from a Base64-encoded string.
     * Python Base64-encodes the encrypted blob before sending it here.
     * Performs an atomic write: write to temp file, then rename.
     */
    public static void writeBook(Path dir, String name, String base64Data) throws IOException {
        SecureWipe.validateBookName(name);
        requireValidDir(dir);

        if (base64Data == null || base64Data.isBlank())
            throw new IllegalArgumentException("Book data must not be empty");

        byte[] data;
        try {
            data = Base64.getDecoder().decode(base64Data.trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Invalid Base64 data for book: " + name);
        }

        Path target = resolvedPath(dir, name);
        Path temp = dir.resolve(name + ".tmp");

        try {
            Files.write(temp, data);
            Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            // Fallback: non-atomic move (most OS support atomic, but just in case)
            Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            // Clean up temp if move failed
            Files.deleteIfExists(temp);
        }
    }

    // ─── Delete ───────────────────────────────────────────────────────────────

    /**
     * Securely wipe and delete a single book file.
     */
    public static void deleteBook(Path dir, String name) throws IOException {
        SecureWipe.validateBookName(name);
        Path target = resolvedPath(dir, name);

        if (!Files.exists(target))
            throw new FileNotFoundException("Book not found: " + name);

        SecureWipe.wipe(target);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private static Path resolvedPath(Path dir, String name) {
        Path resolved = dir.resolve(name).normalize();
        if (!resolved.startsWith(dir))
            throw new SecurityException("Path traversal attempt blocked: " + name);
        return resolved;
    }

    private static void requireValidDir(Path dir) {
        if (dir == null || !Files.exists(dir) || !Files.isDirectory(dir))
            throw new IllegalStateException("Books directory is not set or does not exist");
    }
}
