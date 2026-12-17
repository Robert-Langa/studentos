package com.studentos.backend.controller;

import com.studentos.backend.model.ApiDtos.*;
import com.studentos.backend.service.GeminiAiService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;

@RestController
@RequestMapping("/api/ai")
public class AiController {

    private final GeminiAiService aiService;

    public AiController(GeminiAiService aiService) {
        this.aiService = aiService;
    }

    @PostMapping("/break-it-down")
    public ResponseEntity<?> breakItDown(@RequestBody BreakItDownRequest req) throws Exception {
        if (req.assignmentTitle() == null || req.assignmentTitle().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "assignmentTitle is required."));
        }
        return ResponseEntity.ok(aiService.breakDownAssignment(req));
    }

    @PostMapping("/assistant")
    public ResponseEntity<?> assistant(@RequestBody AssistantRequest req) throws Exception {
        if (req.message() == null || req.message().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "message is required."));
        }
        return ResponseEntity.ok(aiService.runLearningAssistant(req));
    }

    @PostMapping(value = "/transcribe", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> transcribe(@RequestParam("audio") MultipartFile audio) throws Exception {
        if (audio == null || audio.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "No audio recording was received."));
        }
        String mimeType = audio.getContentType() == null ? "audio/webm" : audio.getContentType();
        String transcript = aiService.transcribeVoiceAudio(audio.getBytes(), mimeType);
        return ResponseEntity.ok(new TranscribeResponse(transcript));
    }

    @PostMapping("/speak")
    public ResponseEntity<?> speak(@RequestBody SpeakRequest req) throws Exception {
        if (req.text() == null || req.text().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "text is required for speech synthesis."));
        }
        String clamped = req.text().length() > 12000 ? req.text().substring(0, 12000) : req.text();
        return ResponseEntity.ok(aiService.synthesizeSpeech(clamped, req.voiceName()));
    }

    @PostMapping("/test-understanding")
    public ResponseEntity<?> testUnderstanding(@RequestBody DiagnosticRequest req) throws Exception {
        if (req.topic() == null || req.topic().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("error", "topic is required."));
        }
        return ResponseEntity.ok(aiService.generateDiagnosticAssessment(req));
    }

    @PostMapping("/study-plan")
    public ResponseEntity<?> studyPlan(@RequestBody StudyPlanRequest req) throws Exception {
        if (req.courses() == null || req.courses().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of(
                    "error", "At least one enrolled course is required to generate a study plan."
            ));
        }
        return ResponseEntity.ok(aiService.generateWeeklyStudyPlan(req));
    }
}
