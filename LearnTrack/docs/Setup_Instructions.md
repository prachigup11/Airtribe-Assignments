# Setup Instructions

## JDK used

LearnTrack targets **JDK 17** and uses only standard Java APIs. Newer JDK versions can also compile and run it.

Check the installed tools:

```bash
java -version
javac -version
```

Install a JDK 17 distribution if `javac` is unavailable or the reported version is older than 17. Maven is optional.

## Hello World

Create `HelloWorld.java`:

```java
public class HelloWorld {
    public static void main(String[] args) {
        System.out.println("Hello, World!");
    }
}
```

Compile and run from the directory containing the file:

```bash
javac HelloWorld.java
java HelloWorld
```

The terminal prints `Hello, World!`. `javac` turns the source file into a `.class` file, and the `java` command starts its `main` method.

## Run LearnTrack

From the `LearnTrack` project directory, run `mvn compile` followed by `mvn exec:java`, or use the direct JDK commands in the project [README](../README.md).
