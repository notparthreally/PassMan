import java.nio.file.*;

public class PassManLauncher {
    public static void main(String[] args) throws Exception {
        Path base = Paths.get(System.getProperty("user.dir"));

        Path python = base.resolve("runtime/python/python.exe");
        Path app = base.resolve("runtime/passman.pyz");

        if (!Files.exists(python) || !Files.exists(app)) {
            throw new RuntimeException("PassMan runtime not found");
        }

        new ProcessBuilder(python.toString(), app.toString())
                .inheritIO()
                .start();
    }
}
