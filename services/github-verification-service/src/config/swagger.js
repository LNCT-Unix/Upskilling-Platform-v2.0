import path from "path";
import { fileURLToPath } from "url";
import swaggerJsdoc from "swagger-jsdoc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "GitHub Verification Service API",
      version: "1.0.0",
      description:
        "Verifies public GitHub repositories, generates 3 code-grounded questions via Groq, and evaluates learner answers."
    },
    servers: [
      {
        url: `http://localhost:${process.env.PORT || 3002}`,
        description: "Local server"
      }
    ],
    components: {
      securitySchemes: {
        InternalSecretAuth: {
          type: "apiKey",
          in: "header",
          name: "x-internal-secret",
          description: "Shared internal secret matching INTERNAL_API_KEY in .env"
        }
      },
      schemas: {
        StartVerificationRequest: {
          type: "object",
          required: ["userId", "repoUrl"],
          properties: {
            userId: { type: "string", example: "user-123" },
            repoUrl: {
              type: "string",
              example: "https://github.com/developit/mitt"
            },
            branch: {
              type: "string",
              example: "main"
            },
            targetPath: {
              type: "string",
              description: "Optional folder or file path inside the repo (aliases: folderPath, filePath)",
              example: "src"
            },
            topicOrMilestone: {
              type: "string",
              example: "TypeScript event emitter"
            },
            requestId: {
              type: "string",
              example: "req-gh-001"
            },
            skillId: {
              type: "string",
              example: "44556677-8899-0011-2233-445566778899"
            },
            skillSlug: {
              type: "string",
              example: "typescript-event-emitter"
            }
          }
        },
        SubmitAnswersRequest: {
          type: "object",
          required: ["userId", "userAnswers"],
          properties: {
            userId: { type: "string", example: "user-123" },
            userAnswers: {
              type: "array",
              minItems: 3,
              maxItems: 3,
              items: { type: "string" },
              example: [
                "Answer to q1",
                "Answer to q2",
                "Answer to q3"
              ]
            }
          }
        },
        ErrorResponse: {
          type: "object",
          properties: {
            success: { type: "boolean", example: false },
            message: { type: "string", example: "Error description" }
          }
        }
      }
    },
    security: [{ InternalSecretAuth: [] }]
  },
  // Use __dirname so it works regardless of which directory node is launched from
  apis: [path.join(__dirname, "../routes/*.js").replace(/\\/g, "/")]
};

const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;