require('dotenv').config();

const buildApp = require('./app');

const fastify = buildApp();
const PORT = Number(process.env.PORT || 5000);

async function start() {
  try {
    await fastify.listen({ port: PORT, host: '0.0.0.0' });
  } catch (error) {
    fastify.log.error(error);
    process.exitCode = 1;
  }
}

start();
