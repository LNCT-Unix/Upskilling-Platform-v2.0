export function getStepId(step) {
  return Array.isArray(step) ? step[0] : step.id;
}

export function getStepTitle(step) {
  return Array.isArray(step) ? step[1] : step.title;
}

export function getStepTopics(step) {
  return Array.isArray(step) ? step[2] : step.topics || [];
}

export function getTopicName(topic) {
  return Array.isArray(topic) ? topic[0] : topic.name;
}

export function getTopicPoints(topic) {
  return Array.isArray(topic) ? topic[1] : topic.points || [];
}

export function getTopicKey(step, topic, index) {
  if (!Array.isArray(topic) && topic.id !== undefined && topic.id !== null) {
    return String(topic.id);
  }

  return `${getStepId(step)}-${index}`;
}
