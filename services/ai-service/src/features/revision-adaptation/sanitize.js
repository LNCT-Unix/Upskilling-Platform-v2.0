const { createAiError } = require("../../shared/llmClient");

const RESOURCE_TYPES = new Set(["video", "tutorial", "documentation", "article", "course"]);

function sanitizeResources(rawResources, excludedUrls) {
  if (!Array.isArray(rawResources)) return [];

  const valid = rawResources
    .map((r) => {
      const url = typeof r?.url === "string" ? r.url.trim() : "";
      const title = String(r?.title || "").trim();
      if (!title || !url.startsWith("https://")) return null;
      return {
        title,
        url,
        type: RESOURCE_TYPES.has(r.type) ? r.type : "article",
        platform: String(r.platform || "").trim(),
        description: String(r.description || "").trim(),
      };
    })
    .filter(Boolean);

  const fresh = valid.filter((r) => !excludedUrls.has(r.url));
  return fresh.length > 0 ? fresh : valid;
}

function validateAndSanitizeAdaptation(parsed, existingResourceUrls = []) {
  if (!parsed || !Array.isArray(parsed.topics) || parsed.topics.length === 0) {
    throw createAiError("AI returned no remediation topics");
  }

  const excludedUrls = new Set(
    existingResourceUrls.map((u) => String(u || "").trim()).filter(Boolean)
  );
  const topicIds = new Set();

  const topics = parsed.topics.map((t, i) => {
    const rawId = typeof t?.topicId === "string" ? t.topicId.trim() : "";
    const topicId = rawId && !topicIds.has(rawId) ? rawId : `topic-${i + 1}`;
    topicIds.add(topicId);

    return {
      topicId,
      name: String(t?.name || t?.title || t?.topicName || `Topic ${i + 1}`).trim(),
      reason: String(t?.reason || "").trim(),
      keyPoints: Array.isArray(t?.keyPoints)
        ? t.keyPoints.map((p) => String(p).trim()).filter(Boolean)
        : [],
      resources: sanitizeResources(t?.resources, excludedUrls),
    };
  });

  const rawChecklist = Array.isArray(parsed.checklist) ? parsed.checklist : [];
  let checklist = rawChecklist
    .filter((item) => item && String(item.task || "").trim())
    .map((item, i) => {
      const topicRef = typeof item.topicId === "string" ? item.topicId.trim() : "";
      return {
        itemId:
          typeof item.itemId === "string" && item.itemId.trim()
            ? item.itemId.trim()
            : `check-${i + 1}`,
        topicId: topicIds.has(topicRef) ? topicRef : null,
        task: String(item.task).trim(),
        completed: false,
      };
    });

  if (checklist.length === 0) {
    checklist = topics.map((t, i) => ({
      itemId: `check-${i + 1}`,
      topicId: t.topicId,
      task: `Review ${t.name} and practice key concepts`,
      completed: false,
    }));
  }

  return {
    summary: String(parsed.summary || "").trim(),
    topics,
    checklist,
  };
}

module.exports = {
  sanitizeResources,
  validateAndSanitizeAdaptation,
};
