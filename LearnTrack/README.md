# LearnTrack

LearnTrack is a console-based student and course management application built with Core Java. It manages students, courses, and enrollments in memory and demonstrates object-oriented programming, `ArrayList`, basic validation, and exception handling.

## Features

- Add, list, search, update, and deactivate students.
- Add, list, search, activate, and deactivate courses.
- Enroll active students in active courses, list enrollments, and complete or cancel an enrollment.
- Validate required text and positive durations; handle invalid menu input and missing records without terminating the program.

## Requirements

- JDK 17 or newer.
- Maven 3.8+ (optional; direct `javac` commands are also provided).

## Compile and run

From the `LearnTrack` directory:

```bash
mvn compile
mvn exec:java
```

Or compile with the JDK directly:

```bash
mkdir -p out
find src/main/java -name "*.java" -print0 | xargs -0 javac -d out
java -cp out com.airtribe.learntrack.ui.Main
```

Data is kept in memory and resets when the application exits.

## Project layout

```text
src/main/java/com/airtribe/learntrack/
├── entity/       Person, Student, Course, Enrollment
├── exception/    EntityNotFoundException, InvalidInputException
├── service/      StudentService, CourseService, EnrollmentService
├── ui/           Main console menu
└── util/         IdGenerator, InputValidator
docs/             Setup, JVM basics, and design notes
```

## Class diagram

```text
                         ┌──────────────┐
                         │    Person    │
                         │ id, name, ...│
                         └──────┬───────┘
                                │ extends
                         ┌──────▼───────┐
                         │   Student    │
                         │ batch, active│
                         └──────┬───────┘
                                │ 1
                                │
                                │ 0..*
┌──────────────┐         ┌──────▼───────┐         ┌──────────────┐
│ StudentService│        │  Enrollment  │         │ CourseService│
└──────┬───────┘         │ studentId    │         └──────┬───────┘
       │ manages         │ courseId     │ manages        │
       └────────────────►│ status, date │◄──────────────┘
                         └──────▲───────┘
                                │
                          0..*  │ 1
                         ┌──────┴───────┐
                         │    Course    │
                         │ name, active │
                         └──────────────┘

Main ──uses──► StudentService, CourseService, EnrollmentService
EnrollmentService ──uses──► StudentService, CourseService
```

## Documentation

- [Setup instructions](docs/Setup_Instructions.md)
- [JVM basics](docs/JVM_Basics.md)
- [Design notes](docs/Design_Notes.md)
