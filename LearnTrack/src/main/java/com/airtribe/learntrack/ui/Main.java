package com.airtribe.learntrack.ui;

import com.airtribe.learntrack.entity.Course;
import com.airtribe.learntrack.entity.Enrollment;
import com.airtribe.learntrack.entity.Student;
import com.airtribe.learntrack.exception.EntityNotFoundException;
import com.airtribe.learntrack.exception.InvalidInputException;
import com.airtribe.learntrack.service.CourseService;
import com.airtribe.learntrack.service.EnrollmentService;
import com.airtribe.learntrack.service.StudentService;

import java.util.List;
import java.util.Scanner;

public class Main {
    private final Scanner scanner = new Scanner(System.in);
    private final StudentService studentService = new StudentService();
    private final CourseService courseService = new CourseService();
    private final EnrollmentService enrollmentService =
            new EnrollmentService(studentService, courseService);

    public static void main(String[] args) {
        new Main().run();
    }

    private void run() {
        boolean running = true;
        while (running) {
            System.out.println("\n=== LearnTrack ===");
            System.out.println("1. Student management");
            System.out.println("2. Course management");
            System.out.println("3. Enrollment management");
            System.out.println("0. Exit");
            int choice = readInt("Choose an option: ");
            try {
                switch (choice) {
                    case 1 -> manageStudents();
                    case 2 -> manageCourses();
                    case 3 -> manageEnrollments();
                    case 0 -> running = false;
                    default -> System.out.println("Option not found. Choose 0-3.");
                }
            } catch (EntityNotFoundException | InvalidInputException exception) {
                System.out.println("Unable to complete operation: " + exception.getMessage());
            }
        }
        System.out.println("Goodbye!");
    }

    private void manageStudents() {
        System.out.println("\n-- Students --");
        System.out.println("1. Add student");
        System.out.println("2. View all students");
        System.out.println("3. Search student by ID");
        System.out.println("4. Update student");
        System.out.println("5. Deactivate student");
        switch (readInt("Choose an option: ")) {
            case 1 -> addStudent();
            case 2 -> printList(studentService.listStudents());
            case 3 -> System.out.println(studentService.findStudentById(readInt("Student ID: ")));
            case 4 -> updateStudent();
            case 5 -> {
                studentService.removeStudent(readInt("Student ID: "));
                System.out.println("Student deactivated.");
            }
            default -> System.out.println("Option not found.");
        }
    }

    private void addStudent() {
        Student student = studentService.addStudent(
                readText("First name: "), readText("Last name: "),
                readText("Email: "), readText("Batch: "));
        System.out.println("Student added: " + student);
    }

    private void updateStudent() {
        int id = readInt("Student ID: ");
        Student student = studentService.updateStudent(id,
                readText("First name: "), readText("Last name: "),
                readText("Email: "), readText("Batch: "));
        System.out.println("Student updated: " + student);
    }

    private void manageCourses() {
        System.out.println("\n-- Courses --");
        System.out.println("1. Add course");
        System.out.println("2. View all courses");
        System.out.println("3. Search course by ID");
        System.out.println("4. Activate course");
        System.out.println("5. Deactivate course");
        switch (readInt("Choose an option: ")) {
            case 1 -> {
                Course course = courseService.addCourse(readText("Course name: "),
                        readText("Description: "), readInt("Duration in weeks: "));
                System.out.println("Course added: " + course);
            }
            case 2 -> printList(courseService.listCourses());
            case 3 -> System.out.println(courseService.findCourseById(readInt("Course ID: ")));
            case 4 -> toggleCourse(true);
            case 5 -> toggleCourse(false);
            default -> System.out.println("Option not found.");
        }
    }

    private void toggleCourse(boolean active) {
        courseService.setCourseActive(readInt("Course ID: "), active);
        System.out.println(active ? "Course activated." : "Course deactivated.");
    }

    private void manageEnrollments() {
        System.out.println("\n-- Enrollments --");
        System.out.println("1. Enroll student in course");
        System.out.println("2. View enrollments for student");
        System.out.println("3. View all enrollments");
        System.out.println("4. Mark enrollment completed");
        System.out.println("5. Cancel enrollment");
        switch (readInt("Choose an option: ")) {
            case 1 -> {
                Enrollment enrollment = enrollmentService.enrollStudent(
                        readInt("Student ID: "), readInt("Course ID: "));
                System.out.println("Enrollment created: " + enrollment);
            }
            case 2 -> printList(enrollmentService.listEnrollmentsForStudent(
                    readInt("Student ID: ")));
            case 3 -> printList(enrollmentService.listEnrollments());
            case 4 -> {
                enrollmentService.completeEnrollment(readInt("Enrollment ID: "));
                System.out.println("Enrollment marked completed.");
            }
            case 5 -> {
                enrollmentService.cancelEnrollment(readInt("Enrollment ID: "));
                System.out.println("Enrollment cancelled.");
            }
            default -> System.out.println("Option not found.");
        }
    }

    private int readInt(String prompt) {
        while (true) {
            System.out.print(prompt);
            String value = scanner.nextLine().trim();
            try {
                return Integer.parseInt(value);
            } catch (NumberFormatException exception) {
                System.out.println("Please enter a whole number.");
            }
        }
    }

    private String readText(String prompt) {
        System.out.print(prompt);
        return scanner.nextLine();
    }

    private void printList(List<?> values) {
        if (values.isEmpty()) {
            System.out.println("No records found.");
            return;
        }
        for (Object value : values) {
            System.out.println(value);
        }
    }
}
