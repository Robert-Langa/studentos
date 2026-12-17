package com.studentos.backend.model;

import java.util.List;

public final class ApiDtos {

    private ApiDtos() {}

    // Document Intelligence DTOs
    public record ExtractedDeadlineDto(
            String title,
            String date,
            String type,
            String sourceExcerpt,
            String confidence
    ) {}

    public record GradingBreakdownDto(
            String item,
            String percentage,
            String details,
            String sourceExcerpt
    ) {}

    public record DocumentAnalysisResponse(
            String documentId,
            String storagePath,
            String fileName,
            String fileType,
            long fileSize,
            String extractedContent,
            String summary,
            List<String> keyConcepts,
            List<ExtractedDeadlineDto> extractedDeadlines,
            List<GradingBreakdownDto> gradingBreakdown,
            List<String> requirements,
            List<String> missingOrUnclear
    ) {}

    public record DocumentContextDto(
            String fileName,
            String summary,
            String extractedContent
    ) {}

    // Break It Down DTOs
    public record BreakItDownRequest(
            String courseName,
            String courseCode,
            String assignmentTitle,
            String description,
            String instructions,
            String dueDate,
            List<DocumentContextDto> attachedDocuments
    ) {}

    public record SubtaskDto(
            String id,
            String title,
            int estimatedMinutes
    ) {}

    public record BreakItDownResponse(
            List<String> deliverables,
            List<SubtaskDto> subtasks,
            String rubricExplanation,
            String workPlan,
            List<String> missingInfo,
            double estimatedTotalHours
    ) {}

    // Learning Assistant DTOs
    public record ChatHistoryDto(
            String role,
            String content
    ) {}

    public record AssistantRequest(
            String courseName,
            String courseCode,
            String level,
            String mode,
            String message,
            List<ChatHistoryDto> history,
            List<DocumentContextDto> courseDocuments,
            List<String> weakTopics
    ) {}

    public record FlashcardDto(
            String front,
            String back,
            String sourceRef
    ) {}

    public record InlinePracticeQuestionDto(
            String question,
            List<String> options,
            int correctIndex,
            String explanation
    ) {}

    public record AssistantResponse(
            String answer,
            List<String> citations,
            boolean isFromCourseDocs,
            List<FlashcardDto> flashcards,
            List<InlinePracticeQuestionDto> practiceQuestions,
            List<String> suggestedFollowUps
    ) {}

    // Voice DTOs
    public record TranscribeResponse(String transcript) {}

    public record SpeakRequest(String text, String voiceName) {}

    public record SpeakResponse(String audioBase64, String mimeType) {}

    // Diagnostic Assessment DTOs
    public record DiagnosticRequest(
            String courseName,
            String courseCode,
            String topic,
            String difficulty,
            Integer questionCount,
            List<DocumentContextDto> courseDocuments
    ) {}

    public record DiagnosticQuestionDto(
            String id,
            String question,
            List<String> options,
            int correctIndex,
            String explanation,
            String topicTag,
            String sourceRef
    ) {}

    public record DiagnosticResponse(List<DiagnosticQuestionDto> questions) {}

    // Study Plan DTOs
    public record CourseSummaryDto(
            String courseId,
            String courseName,
            String courseCode
    ) {}

    public record UpcomingDeadlineDto(
            String title,
            String courseId,
            String dueDate,
            String type,
            String priority
    ) {}

    public record StudyPlanRequest(
            Double availableHoursPerWeek,
            Integer preferredSessionMinutes,
            Boolean includeBreaks,
            String commitmentsNotes,
            List<String> revisionTopics,
            List<CourseSummaryDto> courses,
            List<UpcomingDeadlineDto> upcomingDeadlines
    ) {}

    public record StudySessionDto(
            String courseId,
            String topic,
            String dayOfWeek,
            String startTime,
            int duration,
            String sessionType,
            String notes
    ) {}

    public record StudyPlanResponse(
            String rationale,
            List<StudySessionDto> sessions
    ) {}
}
