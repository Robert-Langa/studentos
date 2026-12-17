# StudentOS

**Your entire academic life. One intelligent workspace.**

StudentOS is a full-stack AI-powered academic operating system for university and college students. It combines a React + TypeScript + Tailwind CSS frontend, Firebase Authentication & Firestore persistence, and a complete **Java 21 + Spring Boot 3.4** backend (alongside the Node/Express runtime used by the browser preview).

---

## Architecture Overview

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend UI** | React 19, TypeScript, Vite, Tailwind CSS | Dashboard, Course Workspaces, Document Intelligence UI, Assignments, Calendar, Study Planner, Voice AI Tutor |
| **Database & Auth** | Firebase Authentication + Cloud Firestore | Google Sign-In, per-student private data isolation via `firestore.rules`, courses, documents metadata, assignments, calendar events, chat history |
| **Java Backend (`java-backend/`)** | Java 21, Spring Boot 3.4.13, Maven, Google GenAI Java SDK (`2.9.0`) | Firebase JWT RSA-SHA256 verification, `.pdf`/`.docx`/`.pptx`/image parsing, disk file storage, Gemini AI endpoints, Speech-to-Text (`gemini-3.5-transcribe`), and Text-to-Speech (`gemini-3.8-flash-lite-tts`) |
| **Preview Backend (`server.ts`)** | Node.js, Express, `@google/genai` | Active API host inside the AI Studio preview environment (which runs Node.js without a JDK) |

---

## Java Backend (`java-backend/`)

### Tech Stack & Dependencies (`java-backend/pom.xml`)
- **Java 21** (`<java.version>21</java.version>`)
- **Spring Boot 3.4.13** (`spring-boot-starter-web`, `spring-boot-starter-validation`) — Embedded Tomcat server, REST APIs, Multipart upload handling (25MB max), Jackson JSON serialization
- **Official Google GenAI Java SDK** (`com.google.genai:google-genai:2.9.0`) — Calls Gemini AI models securely server-side
- **Pure JDK Security & ZIP/XML Parsing**:
  - `FirebaseTokenVerifier.java` verifies Firebase JWT `RS256` signatures using Google's X.509 certificates (`java.security.Signature`, `CertificateFactory`)
  - `DocumentParserService.java` extracts text from `.docx` / `.pptx` archives using `java.util.zip.ZipInputStream` and forwards `.pdf` / images inline to Gemini

### Running the Java Backend Locally

Prerequisites: **JDK 21+** and **Apache Maven 3.9+**.

```bash
cd java-backend
export GEMINI_API_KEY="your-gemini-api-key"
mvn spring-boot:run
```

The Java API server starts on `http://localhost:8080` and exposes:
- `GET /api/health`
- `POST /api/documents/analyze`
- `GET /api/documents/file/{userId}/{fileName}`
- `DELETE /api/documents/file/{userId}/{fileName}`
- `POST /api/ai/break-it-down`
- `POST /api/ai/assistant`
- `POST /api/ai/transcribe`
- `POST /api/ai/speak`
- `POST /api/ai/test-understanding`
- `POST /api/ai/study-plan`

To package an executable JAR:

```bash
cd java-backend
mvn clean package
java -jar target/studentos-backend-1.0.0.jar
```

---

## Pushing to GitHub

1. Create a new empty repository on GitHub (do **not** add a README or `.gitignore` on GitHub first).
2. From the project root folder on your machine, initialize Git and push:

```bash
git init
git add .
git commit -m "Add StudentOS full-stack app with Java Spring Boot backend"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/studentos.git
git push -u origin main
```

`.gitignore` is pre-configured to exclude `node_modules/`, `dist/`, `java-backend/target/`, `uploads/`, and `.env*` files so your API keys and private student uploads are never pushed to GitHub.
