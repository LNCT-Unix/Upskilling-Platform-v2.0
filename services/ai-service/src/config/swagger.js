const swaggerAutogen = require('swagger-autogen')();

const doc = {
  info: {
    title: 'AI Service API',
    description: 'Internal microservice for AI-adapted milestone revision plans and mentor skill/assessment generation.'
  },
  host: `localhost:${process.env.PORT || 3000}`,
  securityDefinitions: {
    InternalSecretAuth: {
      type: 'apiKey',
      in: 'header',
      name: 'x-internal-secret',
      description: 'Shared internal secret matching INTERNAL_API_KEY in .env'
    }
  },
  security: [{ InternalSecretAuth: [] }]
};

const outputFile = './src/config/swagger-output.json';
const routes = ['./src/app.js'];

swaggerAutogen(outputFile, routes, doc);