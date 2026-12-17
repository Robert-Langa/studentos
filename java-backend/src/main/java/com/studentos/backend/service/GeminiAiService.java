package com.studentos.backend.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.genai.Client;
import com.google.genai.types.Blob;
import com.google.genai.types.Candidate;
import com.google.genai.types.Content;
import com.google.genai.types.GenerateContentConfig;
import com.google.genai.types.GenerateContentResponse;
import com.google.genai.types.Part;
import com.google.genai.types.PrebuiltVoiceConfig;
import com.google.genai.types.Schema;
import com.google.genai.types.SpeechConfig;
import com.google.genai.types.Type;
import com.google.genai.types.VoiceConfig;
import com.studentos.backend.model.ApiDtos.*;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

@Service
public class GeminiAiService {

    private static final String MODEL_ID = "gemini-4-hydrogen";
    private static final String TRANSCRIBE_MODEL_ID = "gemini-3.5-transcribe";
    private static final String TTS_MODEL_ID = "gemini-3.8-flash-lite-tts";

    private static final Set<String> VALID_VOICES = Set.of("Kore", "Puck", "Charon", "Fenrir", "Zephyr");
    private static final Set<String> VALID_DEADLINE_TYPES = Set.of("assignment", "exam", "quiz", "milestone");
    private static final Set<String> VALID_DAYS = Set.of(
            "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"
    );
    private static final Set<String> VALID_SESSION_TYPES = Set.of("study", "revision", "break", "exam_prep");

    private final Client geminiClient;
    private final ObjectMapper objectMapper;

    public GeminiAiService(Client geminiClient, ObjectMapper objectMapper) {
        this.geminiClient = geminiClient;
        this.objectMapper = objectMapper;
    }

    public record DocumentAnalysisResult(
            String extractedTextExcerpt,
            String summary,
            List<String> keyConcepts,
            List<ExtractedDeadlineDto> extractedDeadlines,
            List<GradingBreakdownDto> gradingBreakdown,
            List<String> requirements,
            List<String> missingOrUnclear
    ) {}

    public DocumentAnalysisResult analyzeAcademicDocument(
            String fileName,
            String courseName,
            String courseCode,
            String docCategory,
            DocumentParserService.ParsedDocumentPayload parsed
    ) throws Exception {
        String systemPrompt = """
                You are StudentOS Document Intelligence, an accurate academic document analyst.
                CRITICAL GROUNDING RULES:
                1. Only extract facts, dates, deadlines, grading percentages, and requirements EXPLICITLY present in the provided document.
                2. NEVER invent, guess, or fabricate assignment deadlines, grading percentages, examination dates, or course requirements.
                3. For every extracted deadline and grading item, include a short verbatim sourceExcerpt (and page/slide number if visible) supporting it.
                4. Normalize dates into ISO format YYYY-MM-DD when a clear calendar date is stated; otherwise write the exact wording from the document (e.g., "Week 6 Friday") and mark confidence as "Needs verification".
                5. If deadlines, grading breakdowns, or requirements are not present in the document, leave those arrays empty and list what information is absent in missingOrUnclear.
                6. In extractedTextExcerpt, provide a clean, faithful transcription/extraction of the document's core text (up to 45,000 characters), preserving slide/page markers or handwritten note text.
                """;

        String promptText = "Analyze this uploaded academic document for course \"" + courseCode + ": " + courseName + "\".\n"
                + "File name: " + fileName + "\n"
                + "Document category: " + docCategory + "\n"
                + ("text".equals(parsed.kind())
                ? "\n--- DOCUMENT CONTENT ---\n" + parsed.extractedText()
                : "\nExamine the attached file carefully (including all pages or handwritten notes).");

        Content content = ("inline_multimodal".equals(parsed.kind()) && parsed.binaryBytes() != null)
                ? Content.fromParts(
                Part.fromBytes(parsed.binaryBytes(), parsed.mimeType()),
                Part.fromText(promptText))
                : Content.fromParts(Part.fromText(promptText));

        Schema deadlineSchema = objectSchema(Map.of(
                "title", stringSchema(),
                "date", stringSchema(),
                "type", stringSchema(),
                "sourceExcerpt", stringSchema(),
                "confidence", stringSchema()
        ), List.of("title", "date", "type", "sourceExcerpt", "confidence"));

        Schema gradingSchema = objectSchema(Map.of(
                "item", stringSchema(),
                "percentage", stringSchema(),
                "details", stringSchema(),
                "sourceExcerpt", stringSchema()
        ), List.of("item", "percentage", "details", "sourceExcerpt"));

        Map<String, Schema> props = new LinkedHashMap<>();
        props.put("extractedTextExcerpt", stringSchema());
        props.put("summary", stringSchema());
        props.put("keyConcepts", arraySchema(stringSchema()));
        props.put("extractedDeadlines", arraySchema(deadlineSchema));
        props.put("gradingBreakdown", arraySchema(gradingSchema));
        props.put("requirements", arraySchema(stringSchema()));
        props.put("missingOrUnclear", arraySchema(stringSchema()));

        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(systemPrompt)))
                .responseMimeType("application/json")
                .responseSchema(objectSchema(props, List.copyOf(props.keySet())))
                .build();

        String rawJson = executeTextWithRetry(() -> geminiClient.models.generateContent(MODEL_ID, content, config));
        JsonNode root = objectMapper.readTree(rawJson);

        String fallbackText = parsed.extractedText() != null && !parsed.extractedText().isBlank()
                ? parsed.extractedText()
                : root.path("extractedTextExcerpt").asText("");

        List<ExtractedDeadlineDto> deadlines = new ArrayList<>();
        for (JsonNode d : root.path("extractedDeadlines")) {
            if (deadlines.size() >= 30) break;
            String dlType = d.path("type").asText("assignment");
            if (!VALID_DEADLINE_TYPES.contains(dlType)) {
                dlType = "assignment";
            }
            deadlines.add(new ExtractedDeadlineDto(
                    truncate(d.path("title").asText("Untitled deadline"), 160),
                    truncate(d.path("date").asText(""), 64),
                    dlType,
                    truncate(d.path("sourceExcerpt").asText(""), 400),
                    truncate(d.path("confidence").asText("Explicit in document"), 60)
            ));
        }

        List<GradingBreakdownDto> grading = new ArrayList<>();
        for (JsonNode g : root.path("gradingBreakdown")) {
            if (grading.size() >= 20) break;
            grading.add(new GradingBreakdownDto(
                    g.path("item").asText(""),
                    g.path("percentage").asText(""),
                    g.path("details").asText(""),
                    g.path("sourceExcerpt").asText("")
            ));
        }

        return new DocumentAnalysisResult(
                truncate(fallbackText, 90000),
                truncate(root.path("summary").asText(""), 14000),
                stringList(root.path("keyConcepts"), 30),
                deadlines,
                grading,
                stringList(root.path("requirements"), 30),
                stringList(root.path("missingOrUnclear"), 20)
        );
    }

    public BreakItDownResponse breakDownAssignment(BreakItDownRequest req) throws Exception {
        String systemPrompt = """
                You are StudentOS Assignment Coach. Help university students understand their assignment and plan how to complete it themselves.
                PRINCIPLES:
                1. NEVER write the assessed essay, code, report, or submission on the student's behalf.
                2. Identify explicit deliverables from the instructions and attached documents.
                3. Break the assignment into concrete, manageable, student-executable subtasks with realistic time estimates in minutes.
                4. Explain any marking rubric clearly if provided; if no rubric is provided, explicitly state that no rubric was found in the provided materials.
                5. Identify missing information, ambiguous specifications, formatting rules, or submission details the student should clarify with their instructor.
                6. Never fabricate requirements or rubric weights not present in the input.
                """;

        List<DocumentContextDto> docs = req.attachedDocuments() == null ? List.of() : req.attachedDocuments();
        StringBuilder docsContext = new StringBuilder();
        if (docs.isEmpty()) {
            docsContext.append("No documents attached.");
        } else {
            int limit = Math.min(docs.size(), 5);
            for (int i = 0; i < limit; i++) {
                DocumentContextDto doc = docs.get(i);
                docsContext.append("[Attached Document ").append(i + 1).append(": ").append(nonNull(doc.fileName())).append("]\n")
                        .append("Summary: ").append(nonNull(doc.summary())).append("\n")
                        .append("Excerpt:\n").append(truncate(nonNull(doc.extractedContent()), 12000)).append("\n\n");
            }
        }

        String prompt = "Course: " + nonNull(req.courseCode()) + " — " + nonNull(req.courseName()) + "\n"
                + "Assignment Title: " + nonNull(req.assignmentTitle()) + "\n"
                + "Due Date: " + nonNull(req.dueDate()) + "\n"
                + "Description: " + fallback(req.description(), "None provided") + "\n"
                + "Instructions: " + fallback(req.instructions(), "None provided") + "\n\n"
                + "Attached Course / Assignment Materials:\n" + docsContext;

        Schema subtaskSchema = objectSchema(Map.of(
                "id", stringSchema(),
                "title", stringSchema(),
                "estimatedMinutes", integerSchema()
        ), List.of("id", "title", "estimatedMinutes"));

        Map<String, Schema> props = new LinkedHashMap<>();
        props.put("deliverables", arraySchema(stringSchema()));
        props.put("subtasks", arraySchema(subtaskSchema));
        props.put("rubricExplanation", stringSchema());
        props.put("workPlan", stringSchema());
        props.put("missingInfo", arraySchema(stringSchema()));
        props.put("estimatedTotalHours", numberSchema());

        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(systemPrompt)))
                .responseMimeType("application/json")
                .responseSchema(objectSchema(props, List.copyOf(props.keySet())))
                .build();

        String rawJson = executeTextWithRetry(() ->
                geminiClient.models.generateContent(MODEL_ID, Content.fromParts(Part.fromText(prompt)), config));
        JsonNode root = objectMapper.readTree(rawJson);

        List<SubtaskDto> subtasks = new ArrayList<>();
        int idx = 1;
        for (JsonNode s : root.path("subtasks")) {
            if (subtasks.size() >= 30) break;
            int mins = Math.max(10, Math.min(480, s.path("estimatedMinutes").asInt(45)));
            subtasks.add(new SubtaskDto(
                    fallback(s.path("id").asText(""), "step_" + idx),
                    truncate(fallback(s.path("title").asText(""), "Step " + idx), 240),
                    mins
            ));
            idx++;
        }

        double hours = Math.max(0.5, Math.min(200.0, root.path("estimatedTotalHours").asDouble(3.0)));

        return new BreakItDownResponse(
                stringList(root.path("deliverables"), 25),
                subtasks,
                truncate(root.path("rubricExplanation").asText(""), 9500),
                truncate(root.path("workPlan").asText(""), 9500),
                stringList(root.path("missingInfo"), 20),
                hours
        );
    }

    public AssistantResponse runLearningAssistant(AssistantRequest req) throws Exception {
        String level = Set.of("beginner", "intermediate", "advanced").contains(req.level())
                ? req.level() : "intermediate";
        String mode = Set.of("qa", "explain", "summary", "flashcards", "practice", "revision_plan").contains(req.mode())
                ? req.mode() : "qa";

        String systemPrompt = "You are the StudentOS Personalised Learning Assistant for course \""
                + nonNull(req.courseCode()) + ": " + nonNull(req.courseName()) + "\".\n"
                + """
                STRICT ACADEMIC INTEGRITY & GROUNDING RULES:
                1. Prioritise the student's uploaded course materials below as your primary source of truth.
                2. NEVER assume information from another course applies to this course.
                3. Clearly distinguish between information explicitly found in the uploaded course documents versus general academic explanations. Set isFromCourseDocs=true only when the core answer is directly supported by the uploaded documents.
                4. Whenever referencing uploaded materials, include explicit citations (file name, page/slide number, or section) in the citations array.
                5. If the student asks about specific course policies, dates, or requirements not present in the uploaded documents, explicitly state that the uploaded documents do not contain that information.
                6. Adapt explanation depth to the requested knowledge level (beginner: intuitive analogies & plain language; intermediate: university lecture rigor; advanced: formal definitions, proofs, edge cases).
                7. Mode guidance:
                   - "qa" / "explain": Answer clearly with step-by-step reasoning.
                   - "summary": Produce structured topic study notes.
                   - "flashcards": Populate the flashcards array with 5-8 crisp Q&A cards plus a brief overview in answer.
                   - "practice": Populate practiceQuestions with 3-5 diagnostic multiple-choice questions and step-by-step explanations.
                   - "revision_plan": Build a targeted revision plan prioritising weakTopics if provided.
                """;

        List<DocumentContextDto> docs = req.courseDocuments() == null ? List.of() : req.courseDocuments();
        StringBuilder docsBlock = new StringBuilder();
        if (docs.isEmpty()) {
            docsBlock.append("NO UPLOADED DOCUMENTS FOR THIS COURSE YET. Clearly inform the student when providing general disciplinary explanation instead of course-specific document facts.");
        } else {
            int limit = Math.min(docs.size(), 8);
            for (int i = 0; i < limit; i++) {
                DocumentContextDto d = docs.get(i);
                docsBlock.append("=== Course Document ").append(i + 1).append(": ").append(nonNull(d.fileName())).append(" ===\n")
                        .append("Summary: ").append(nonNull(d.summary())).append("\n")
                        .append("Content Excerpt:\n").append(truncate(nonNull(d.extractedContent()), 14000)).append("\n\n");
            }
        }

        List<ChatHistoryDto> history = req.history() == null ? List.of() : req.history();
        StringBuilder historyBlock = new StringBuilder();
        if (history.isEmpty()) {
            historyBlock.append("None");
        } else {
            int start = Math.max(0, history.size() - 6);
            for (int i = start; i < history.size(); i++) {
                ChatHistoryDto h = history.get(i);
                historyBlock.append("user".equals(h.role()) ? "Student: " : "Assistant: ")
                        .append(nonNull(h.content())).append("\n");
            }
        }

        String weakTopics = (req.weakTopics() != null && !req.weakTopics().isEmpty())
                ? String.join(", ", req.weakTopics().stream().limit(10).toList())
                : "None recorded yet";

        String prompt = "Mode: " + mode + "\n"
                + "Knowledge Level: " + level + "\n"
                + "Weak Topics from Practice Assessments: " + weakTopics + "\n\n"
                + "Recent Conversation:\n" + historyBlock + "\n\n"
                + "Selected Course Materials:\n" + docsBlock + "\n\n"
                + "Student Request:\n" + nonNull(req.message());

        Schema flashcardSchema = objectSchema(Map.of(
                "front", stringSchema(),
                "back", stringSchema(),
                "sourceRef", stringSchema()
        ), List.of("front", "back", "sourceRef"));

        Schema practiceSchema = objectSchema(Map.of(
                "question", stringSchema(),
                "options", arraySchema(stringSchema()),
                "correctIndex", integerSchema(),
                "explanation", stringSchema()
        ), List.of("question", "options", "correctIndex", "explanation"));

        Map<String, Schema> props = new LinkedHashMap<>();
        props.put("answer", stringSchema());
        props.put("citations", arraySchema(stringSchema()));
        props.put("isFromCourseDocs", booleanSchema());
        props.put("flashcards", arraySchema(flashcardSchema));
        props.put("practiceQuestions", arraySchema(practiceSchema));
        props.put("suggestedFollowUps", arraySchema(stringSchema()));

        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(systemPrompt)))
                .responseMimeType("application/json")
                .responseSchema(objectSchema(props, List.copyOf(props.keySet())))
                .build();

        String rawJson = executeTextWithRetry(() ->
                geminiClient.models.generateContent(MODEL_ID, Content.fromParts(Part.fromText(prompt)), config));
        JsonNode root = objectMapper.readTree(rawJson);

        List<FlashcardDto> flashcards = new ArrayList<>();
        for (JsonNode fc : root.path("flashcards")) {
            if (flashcards.size() >= 12) break;
            flashcards.add(new FlashcardDto(
                    fc.path("front").asText(""),
                    fc.path("back").asText(""),
                    fc.path("sourceRef").asText("")
            ));
        }

        List<InlinePracticeQuestionDto> practiceQuestions = new ArrayList<>();
        for (JsonNode pq : root.path("practiceQuestions")) {
            if (practiceQuestions.size() >= 10) break;
            List<String> opts = stringList(pq.path("options"), 4);
            int maxIdx = Math.max(0, opts.size() - 1);
            int correctIdx = Math.max(0, Math.min(maxIdx, pq.path("correctIndex").asInt(0)));
            practiceQuestions.add(new InlinePracticeQuestionDto(
                    pq.path("question").asText(""),
                    opts,
                    correctIdx,
                    pq.path("explanation").asText("")
            ));
        }

        return new AssistantResponse(
                truncate(root.path("answer").asText(""), 28000),
                stringList(root.path("citations"), 20),
                root.path("isFromCourseDocs").asBoolean(false),
                flashcards,
                practiceQuestions,
                stringList(root.path("suggestedFollowUps"), 4)
        );
    }

    public DiagnosticResponse generateDiagnosticAssessment(DiagnosticRequest req) throws Exception {
        int count = Math.max(3, Math.min(10, req.questionCount() == null ? 5 : req.questionCount()));
        String difficulty = Set.of("beginner", "intermediate", "advanced").contains(req.difficulty())
                ? req.difficulty() : "intermediate";

        List<DocumentContextDto> docs = req.courseDocuments() == null ? List.of() : req.courseDocuments();
        StringBuilder docsBlock = new StringBuilder();
        if (docs.isEmpty()) {
            docsBlock.append("No uploaded documents available; generate standard university-level practice questions for this subject and note \"General disciplinary knowledge\" in sourceRef.");
        } else {
            int limit = Math.min(docs.size(), 8);
            for (int i = 0; i < limit; i++) {
                DocumentContextDto d = docs.get(i);
                docsBlock.append("[Doc ").append(i + 1).append(": ").append(nonNull(d.fileName())).append("]\n")
                        .append(nonNull(d.summary())).append("\n")
                        .append(truncate(nonNull(d.extractedContent()), 10000)).append("\n\n");
            }
        }

        String prompt = "Create a " + count + "-question diagnostic practice quiz for \""
                + nonNull(req.courseCode()) + ": " + nonNull(req.courseName())
                + "\" focused on topic \"" + nonNull(req.topic()) + "\" at " + difficulty
                + " level.\n\nCourse Materials:\n" + docsBlock;

        Map<String, Schema> qProps = new LinkedHashMap<>();
        qProps.put("id", stringSchema());
        qProps.put("question", stringSchema());
        qProps.put("options", arraySchema(stringSchema()));
        qProps.put("correctIndex", integerSchema());
        qProps.put("explanation", stringSchema());
        qProps.put("topicTag", stringSchema());
        qProps.put("sourceRef", stringSchema());

        Schema questionSchema = objectSchema(qProps, List.copyOf(qProps.keySet()));
        Schema rootSchema = objectSchema(Map.of("questions", arraySchema(questionSchema)), List.of("questions"));

        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(
                        "Generate high-quality multiple-choice diagnostic questions with exactly 4 options each. Provide clear educational step-by-step explanations for why the correct answer works and why common misconceptions fail. Tag each question with a concise topicTag so weak areas can be identified. Never present this as an official graded exam."
                )))
                .responseMimeType("application/json")
                .responseSchema(rootSchema)
                .build();

        String rawJson = executeTextWithRetry(() ->
                geminiClient.models.generateContent(MODEL_ID, Content.fromParts(Part.fromText(prompt)), config));
        JsonNode root = objectMapper.readTree(rawJson);

        List<DiagnosticQuestionDto> questions = new ArrayList<>();
        int idx = 1;
        for (JsonNode q : root.path("questions")) {
            if (questions.size() >= 15) break;
            List<String> opts = stringList(q.path("options"), 4);
            int maxIdx = Math.max(0, opts.size() - 1);
            int correctIdx = Math.max(0, Math.min(maxIdx, q.path("correctIndex").asInt(0)));
            questions.add(new DiagnosticQuestionDto(
                    fallback(q.path("id").asText(""), "q_" + idx),
                    q.path("question").asText(""),
                    opts,
                    correctIdx,
                    q.path("explanation").asText(""),
                    fallback(q.path("topicTag").asText(""), req.topic()),
                    fallback(q.path("sourceRef").asText(""), "General knowledge")
            ));
            idx++;
        }

        return new DiagnosticResponse(questions);
    }

    public StudyPlanResponse generateWeeklyStudyPlan(StudyPlanRequest req) throws Exception {
        double availableHours = Math.max(2.0, Math.min(80.0, req.availableHoursPerWeek() == null ? 15.0 : req.availableHoursPerWeek()));
        int sessionMinutes = Math.max(25, Math.min(180, req.preferredSessionMinutes() == null ? 50 : req.preferredSessionMinutes()));
        boolean includeBreaks = Boolean.TRUE.equals(req.includeBreaks());

        List<CourseSummaryDto> courses = req.courses() == null ? List.of() : req.courses().stream().limit(20).toList();
        Set<String> validCourseIds = courses.stream()
                .map(CourseSummaryDto::courseId)
                .collect(java.util.stream.Collectors.toSet());

        StringBuilder courseLines = new StringBuilder();
        for (CourseSummaryDto c : courses) {
            courseLines.append("- ").append(c.courseId()).append(": ")
                    .append(nonNull(c.courseCode())).append(" ").append(nonNull(c.courseName())).append("\n");
        }

        List<UpcomingDeadlineDto> deadlines = req.upcomingDeadlines() == null ? List.of() : req.upcomingDeadlines().stream().limit(30).toList();
        StringBuilder deadlineLines = new StringBuilder();
        if (deadlines.isEmpty()) {
            deadlineLines.append("No urgent deadlines logged yet");
        } else {
            for (UpcomingDeadlineDto d : deadlines) {
                deadlineLines.append("- [").append(nonNull(d.type())).append(" | ").append(nonNull(d.priority())).append("] ")
                        .append(nonNull(d.title())).append(" (Course: ").append(nonNull(d.courseId()))
                        .append(", Due: ").append(nonNull(d.dueDate())).append(")\n");
            }
        }

        String revisionTopics = (req.revisionTopics() != null && !req.revisionTopics().isEmpty())
                ? String.join(", ", req.revisionTopics().stream().limit(15).toList())
                : "Balanced coverage across active courses";

        String prompt = "Generate a realistic, sustainable weekly study schedule.\n"
                + "Available study hours this week: " + availableHours + " hours\n"
                + "Preferred session block length: " + sessionMinutes + " minutes\n"
                + "Include structured breaks: " + (includeBreaks ? "Yes" : "No") + "\n"
                + "Personal commitments / blocked times to respect: " + fallback(req.commitmentsNotes(), "None specified") + "\n"
                + "Priority revision topics: " + revisionTopics + "\n\n"
                + "Enrolled Courses:\n" + courseLines + "\n"
                + "Upcoming Deadlines & Exams:\n" + deadlineLines;

        Map<String, Schema> sessionProps = new LinkedHashMap<>();
        sessionProps.put("courseId", stringSchema());
        sessionProps.put("topic", stringSchema());
        sessionProps.put("dayOfWeek", stringSchema());
        sessionProps.put("startTime", stringSchema());
        sessionProps.put("duration", integerSchema());
        sessionProps.put("sessionType", stringSchema());
        sessionProps.put("notes", stringSchema());

        Schema sessionSchema = objectSchema(sessionProps, List.copyOf(sessionProps.keySet()));
        Schema rootSchema = objectSchema(Map.of(
                "rationale", stringSchema(),
                "sessions", arraySchema(sessionSchema)
        ), List.of("rationale", "sessions"));

        GenerateContentConfig config = GenerateContentConfig.builder()
                .systemInstruction(Content.fromParts(Part.fromText(
                        "You are StudentOS Academic Planner. Create a realistic weekly study schedule that respects the student's available hours and personal commitments, avoids burnout/marathon cramming, spaces revision across the week, and prioritises approaching exams and high-priority assignments.\nUse ONLY the exact courseId values provided (or \"general\" for break sessions). Use 24-hour HH:MM startTime format (e.g., \"09:00\", \"14:30\")."
                )))
                .responseMimeType("application/json")
                .responseSchema(rootSchema)
                .build();

        String rawJson = executeTextWithRetry(() ->
                geminiClient.models.generateContent(MODEL_ID, Content.fromParts(Part.fromText(prompt)), config));
        JsonNode root = objectMapper.readTree(rawJson);

        List<StudySessionDto> sessions = new ArrayList<>();
        for (JsonNode s : root.path("sessions")) {
            if (sessions.size() >= 35) break;
            String cid = s.path("courseId").asText("");
            String day = s.path("dayOfWeek").asText("Monday");
            String stype = s.path("sessionType").asText("study");
            sessions.add(new StudySessionDto(
                    validCourseIds.contains(cid) ? cid : "general",
                    truncate(fallback(s.path("topic").asText(""), "Focused Study"), 220),
                    VALID_DAYS.contains(day) ? day : "Monday",
                    truncate(fallback(s.path("startTime").asText(""), "09:00"), 16),
                    Math.max(10, Math.min(240, s.path("duration").asInt(50))),
                    VALID_SESSION_TYPES.contains(stype) ? stype : "study",
                    truncate(s.path("notes").asText(""), 500)
            ));
        }

        return new StudyPlanResponse(root.path("rationale").asText(""), sessions);
    }

    public String transcribeVoiceAudio(byte[] audioBytes, String rawMimeType) throws Exception {
        if (audioBytes == null || audioBytes.length == 0) {
            throw new IllegalArgumentException("Recorded audio was empty.");
        }
        String mimeType = normalizeAudioMimeType(rawMimeType);

        Content content = Content.fromParts(
                Part.fromBytes(audioBytes, mimeType),
                Part.fromText("Transcribe the spoken academic question or note accurately. Return only the spoken words without extra commentary or timestamps.")
        );

        Exception lastError = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            try {
                GenerateContentResponse response = geminiClient.models.generateContent(TRANSCRIBE_MODEL_ID, content, null);
                String text = response.text();
                return text == null ? "" : text.trim();
            } catch (Exception ex) {
                lastError = ex;
                if (!isTransient(ex) || attempt == 2) break;
                Thread.sleep(600L * (1L << attempt));
            }
        }
        throw lastError != null ? lastError : new IllegalStateException("Audio transcription failed.");
    }

    public SpeakResponse synthesizeSpeech(String rawText, String requestedVoice) throws Exception {
        String cleaned = cleanTextForSpeech(rawText);
        if (cleaned.isEmpty()) {
            throw new IllegalArgumentException("No speakable text provided.");
        }

        String resolvedVoice = VALID_VOICES.contains(requestedVoice) ? requestedVoice : "Kore";

        GenerateContentConfig config = GenerateContentConfig.builder()
                .responseModalities(List.of("AUDIO"))
                .speechConfig(
                        SpeechConfig.builder()
                                .voiceConfig(
                                        VoiceConfig.builder()
                                                .prebuiltVoiceConfig(
                                                        PrebuiltVoiceConfig.builder()
                                                                .voiceName(resolvedVoice)
                                                                .build()
                                                )
                                                .build()
                                )
                                .build()
                )
                .build();

        Content content = Content.fromParts(Part.fromText(cleaned));

        Exception lastError = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            try {
                GenerateContentResponse response = geminiClient.models.generateContent(TTS_MODEL_ID, content, config);
                byte[] wavBytes = extractInlineBytes(response);
                if (wavBytes == null || wavBytes.length == 0) {
                    throw new IllegalStateException("Speech synthesis returned empty audio data.");
                }
                return new SpeakResponse(Base64.getEncoder().encodeToString(wavBytes), "audio/wav");
            } catch (Exception ex) {
                lastError = ex;
                if (!isTransient(ex) || attempt == 2) break;
                Thread.sleep(600L * (1L << attempt));
            }
        }
        throw lastError != null ? lastError : new IllegalStateException("Speech synthesis failed.");
    }

    private byte[] extractInlineBytes(GenerateContentResponse response) {
        if (response.candidates().isEmpty() || response.candidates().get().isEmpty()) {
            return null;
        }
        Candidate candidate = response.candidates().get().get(0);
        if (candidate.content().isEmpty() || candidate.content().get().parts().isEmpty()) {
            return null;
        }
        for (Part part : candidate.content().get().parts().get()) {
            if (part.inlineData().isPresent()) {
                Blob blob = part.inlineData().get();
                if (blob.data().isPresent()) {
                    return blob.data().get();
                }
            }
        }
        return null;
    }

    private String executeTextWithRetry(Supplier<GenerateContentResponse> call) throws Exception {
        Exception lastError = null;
        for (int attempt = 0; attempt < 3; attempt++) {
            try {
                GenerateContentResponse response = call.get();
                String text = response.text();
                if (text == null || text.isBlank()) {
                    throw new IllegalStateException("Gemini returned an empty response.");
                }
                return text;
            } catch (Exception ex) {
                lastError = ex;
                if (!isTransient(ex) || attempt == 2) break;
                Thread.sleep(600L * (1L << attempt));
            }
        }
        throw lastError != null ? lastError : new IllegalStateException("Gemini request failed.");
    }

    private boolean isTransient(Exception ex) {
        String msg = ex.getMessage() == null ? "" : ex.getMessage();
        return msg.contains("503") || msg.contains("UNAVAILABLE") || msg.contains("ETIMEDOUT");
    }

    private String normalizeAudioMimeType(String raw) {
        String base = raw == null ? "" : raw.split(";")[0].trim().toLowerCase(Locale.ROOT);
        if ("audio/m4a".equals(base) || "audio/x-m4a".equals(base)) return "audio/mp4";
        if ("audio/mp3".equals(base)) return "audio/mpeg";
        if (Set.of("audio/webm", "audio/mp4", "audio/ogg", "audio/wav", "audio/mpeg", "audio/flac", "audio/aac")
                .contains(base)) {
            return base;
        }
        return "audio/webm";
    }

    private String cleanTextForSpeech(String rawText) {
        if (rawText == null) return "";
        String cleaned = rawText
                .replaceAll("```[\\s\\S]*?```", " Code snippet omitted. ")
                .replaceAll("`([^`]+)`", "$1")
                .replaceAll("(?m)^#{1,6}\\s+", "")
                .replaceAll("\\*\\*([^*]+)\\*\\*", "$1")
                .replaceAll("\\*([^*]+)\\*", "$1")
                .replaceAll("(?m)^\\s*[-*•]\\s+", "")
                .replaceAll("\\[([^\\]]+)\\]\\([^)]+\\)", "$1")
                .replaceAll("\\s+", " ")
                .trim();
        return truncate(cleaned, 3500);
    }

    private static Schema stringSchema() {
        return Schema.builder().type(Type.Known.STRING).build();
    }

    private static Schema integerSchema() {
        return Schema.builder().type(Type.Known.INTEGER).build();
    }

    private static Schema numberSchema() {
        return Schema.builder().type(Type.Known.NUMBER).build();
    }

    private static Schema booleanSchema() {
        return Schema.builder().type(Type.Known.BOOLEAN).build();
    }

    private static Schema arraySchema(Schema items) {
        return Schema.builder().type(Type.Known.ARRAY).items(items).build();
    }

    private static Schema objectSchema(Map<String, Schema> properties, List<String> required) {
        return Schema.builder()
                .type(Type.Known.OBJECT)
                .properties(properties)
                .required(required)
                .build();
    }

    private static List<String> stringList(JsonNode arrayNode, int maxItems) {
        List<String> list = new ArrayList<>();
        if (arrayNode != null && arrayNode.isArray()) {
            for (JsonNode n : arrayNode) {
                if (list.size() >= maxItems) break;
                list.add(n.asText(""));
            }
        }
        return list;
    }

    private static String nonNull(String s) {
        return s == null ? "" : s;
    }

    private static String fallback(String s, String def) {
        return (s == null || s.isBlank()) ? def : s;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
