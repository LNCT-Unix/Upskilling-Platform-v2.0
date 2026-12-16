const crypto = require("crypto");
const kafka = require("./client");

const producer = kafka.producer();
let isConnected = false;

async function connectProducer() {
  if (!isConnected) {
    await producer.connect();
    isConnected = true;
    console.log("[Kafka] Producer connected");
  }
}

async function publishEvent(topic, key, eventType, payload, correlationId = null) {
  await connectProducer();
  const message = {
    eventId: crypto.randomUUID(),
    eventType,
    version: 1,
    occurredAt: new Date().toISOString(),
    correlationId,
    payload,
  };

  await producer.send({
    topic,
    messages: [{ key: String(key), value: JSON.stringify(message) }],
  });
}

async function disconnectProducer() {
  if (isConnected) {
    await producer.disconnect();
    isConnected = false;
  }
}

module.exports = { connectProducer, publishEvent, disconnectProducer };