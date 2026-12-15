const swaggerAutogen = require('swagger-autogen')();

const doc = {
  info: {
    title: 'Revision Roadmap Service API',
    description: 'Generates AI-adapted revision roadmaps when a milestone is failed and manages checklist progress.'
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