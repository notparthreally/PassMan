// SPDX-License-Identifier: GPL-3.0-only
/**
 * PassMan — Java Vault Manager
 *
 * This is the entry point for the Java side of PassMan.
 *
 * Responsibilities:
 *   - File I/O for all vault books and dead drops
 *   - Configuration management (passman_config.json)
 *   - Secure wipe on delete/nuke
 *   - Path validation and traversal prevention
 *   - JSON IPC over stdin/stdout with the Python crypto layer
 *
 * Python spawns this process and communicates via newline-delimited
 * JSON messages on stdin/stdout. stderr is available for debug logging.
 *
 * Java deliberately has NO access to encryption keys or plaintext data.
 * It treats all book blobs as opaque Base64-encoded byte arrays.
 * Encryption and decryption happen entirely in Python.
 *
 * Usage:
 *   java -cp . BookManager
 *
 * Build:
 *   javac *.java
 *   jar cfe BookManager.jar BookManager *.class
 *   java -jar BookManager.jar
 */
public class BookManager {

    private static final String VERSION = "0.1.0";

    public static void main(String[] args) {
        System.err.println("PassMan Java Vault Manager v" + VERSION);
        System.err.println("Waiting for IPC commands on stdin...");

        // Ensure stdout is not line-buffered by the JVM
        System.setOut(new java.io.PrintStream(System.out, true, java.nio.charset.StandardCharsets.UTF_8));

        // Startup self-check
        try {
            runStartupChecks();
        } catch (Exception e) {
            System.err.println("[PassMan Java] Startup check failed: " + e.getMessage());
            // Non-fatal: Python will receive errors when it tries to use commands
        }

        // Start IPC loop — blocks until stdin is closed (Python process exits)
        IPCHandler handler = new IPCHandler(System.in, System.out, System.err);
        handler.run();
    }

    // ─── Startup Checks ───────────────────────────────────────────────────────

    private static void runStartupChecks() {
        // Confirm config is readable if it exists
        String dir = Config.getBooksDir();
        if (dir != null) {
            System.err.println("[PassMan Java] Books directory: " + dir);
            if (!Config.isBooksDirectoryValid()) {
                System.err.println("[PassMan Java] WARNING: Configured books directory does not exist: " + dir);
            }
        } else {
            System.err.println("[PassMan Java] No books directory configured yet");
        }
    }
}
