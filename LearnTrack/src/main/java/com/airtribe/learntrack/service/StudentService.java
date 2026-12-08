package com.airtribe.learntrack.service;

import com.airtribe.learntrack.entity.Student;
import com.airtribe.learntrack.exception.EntityNotFoundException;
import com.airtribe.learntrack.util.IdGenerator;
import com.airtribe.learntrack.util.InputValidator;

import java.util.ArrayList;
import java.util.List;

public class StudentService {
    private final List<Student> students = new ArrayList<>();

    public Student addStudent(String firstName, String lastName, String email, String batch) {
        Student student = new Student(IdGenerator.getNextStudentId(),
                InputValidator.requireText(firstName, "First name"),
                InputValidator.requireText(lastName, "Last name"),
                InputValidator.requireText(email, "Email"),
                InputValidator.requireText(batch, "Batch"));
        return addStudent(student);
    }

    public Student addStudent(Student student) {
        if (student.getId() <= 0) {
            student.setId(IdGenerator.getNextStudentId());
        }
        students.add(student);
        return student;
    }

    public Student findStudentById(int id) {
        return students.stream()
                .filter(student -> student.getId() == id)
                .findFirst()
                .orElseThrow(() -> new EntityNotFoundException("Student " + id + " was not found."));
    }

    public Student updateStudent(int id, String firstName, String lastName, String email, String batch) {
        Student student = findStudentById(id);
        student.setFirstName(InputValidator.requireText(firstName, "First name"));
        student.setLastName(InputValidator.requireText(lastName, "Last name"));
        student.setEmail(InputValidator.requireText(email, "Email"));
        student.setBatch(InputValidator.requireText(batch, "Batch"));
        return student;
    }

    public void removeStudent(int id) {
        findStudentById(id).setActive(false);
    }

    public List<Student> listStudents() {
        return new ArrayList<>(students);
    }
}
