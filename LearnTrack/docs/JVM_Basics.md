# JVM Basics

The **JDK** (Java Development Kit) is the toolkit developers install. It includes tools such as `javac` to compile source code and the runtime components needed to run Java programs. The **JRE** (Java Runtime Environment) is the runtime portion: the Java Virtual Machine plus the standard libraries used by applications. The **JVM** (Java Virtual Machine) executes Java bytecode and manages the running program.

When `javac` compiles a `.java` source file, it produces **bytecode** in a `.class` file. The JVM for a particular operating system and processor interprets or compiles that bytecode for execution. This is the basis of **“write once, run anywhere”**: the same compiled bytecode can run on different systems as long as a compatible JVM is available. The program may still depend on operating-system-specific features, so the phrase describes Java's portability rather than a guarantee that every application is platform-independent.
