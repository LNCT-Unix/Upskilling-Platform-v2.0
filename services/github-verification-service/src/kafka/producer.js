import crypto from "crypto";
import kafka from "./client.js";

const producer = kafka.producer();
let isConnected = false;

export async function connectProducer() {
  if (!isConnected) {
    await producer.connect();
    isConnected = true;
    console.log("[Kafka] Producer connected");
  }
}

export async function publishEvent(topic, key, eventType, payload, correlationId = null) {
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

export async function disconnectProducer() {
  if (isConnected) {
    await producer.disconnect();
    isConnected = false;
  }
}